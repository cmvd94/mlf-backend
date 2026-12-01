import { inject, injectable } from "tsyringe";
import { Logger } from "winston";
import { PurchaseModel } from "@/domain/entities/admin/Purchase";
import { GodownStockModel, StockSourceType } from "@/domain/entities/admin/GodownStock";
import { GodownModel, GodownType } from "@/domain/entities/admin/Godown";
import { ItemModel } from "@/domain/entities/admin/Item";
import { ProcessProgramModel } from "@/domain/entities/admin/ProcessProgram";
import { StockTransferModel } from "@/domain/entities/admin/StockTransfer";
import { getFinancialYearLabel, roundAmount, roundQuantity, roundRate } from "@/shared/utils/formatUtils";

@injectable()
export class InitializeOnStartup {
  constructor(
    @inject("CommonLogger")
    private logger: Logger
  ) {}

  public async initialize() {
    this.logger.info("Starting server initialization tasks...");
    await this.backfillPurchaseGodownStocks();
    await this.reconcileItemStocks();
    await this.sanitizeGodownStockDecimals();
    await this.backfillProcessProgramCompanyGodown();
    await this.backfillProcessProgramFinancialYear();
    this.logger.info("Server initialization tasks completed.");
  }

  private async backfillProcessProgramFinancialYear() {
    try {
      const programsWithoutFy = await ProcessProgramModel.find({
        $or: [
          { financialYear: { $exists: false } },
          { financialYear: null },
          { financialYear: "" },
        ],
      }).select("_id date createdAt");

      let updatedCount = 0;
      for (const prog of programsWithoutFy) {
        const fy = getFinancialYearLabel(prog.date || prog.createdAt || new Date());
        await ProcessProgramModel.updateOne(
          { _id: prog._id },
          { $set: { financialYear: fy } }
        );
        updatedCount++;
      }

      if (updatedCount > 0) {
        this.logger.info(`Backfilled financialYear for ${updatedCount} ProcessProgram documents.`);
      }

      // Ensure legacy global unique index on programNumber is replaced by (programNumber, financialYear)
      const indexes = await ProcessProgramModel.collection.indexes();
      let droppedLegacyIndex = false;
      for (const idx of indexes) {
        if (
          idx.name &&
          idx.name !== "_id_" &&
          idx.unique &&
          idx.key &&
          idx.key.programNumber === 1 &&
          !idx.key.financialYear
        ) {
          await ProcessProgramModel.collection.dropIndex(idx.name);
          droppedLegacyIndex = true;
          this.logger.info(`Dropped legacy unique index ${idx.name} on ProcessProgram.`);
        }
      }
      if (droppedLegacyIndex) {
        await ProcessProgramModel.syncIndexes();
        this.logger.info("Synced ProcessProgram indexes with financialYear scope.");
      }
    } catch (err) {
      this.logger.warn(`Could not backfill ProcessProgram financialYear or sync indexes: ${err}`);
    }
  }

  private async backfillProcessProgramCompanyGodown() {
    try {
      const programsWithoutCompany = await ProcessProgramModel.find({
        $or: [{ companyGodownId: { $exists: false } }, { companyGodownId: null }],
        isDeleted: false,
      });

      let updatedCount = 0;
      for (const prog of programsWithoutCompany) {
        let candidate: any = prog.consignor?.godownId;
        if (!candidate && prog.stockTransferId) {
          const st: any = await StockTransferModel.findById(prog.stockTransferId);
          if (st) {
            candidate = st.sourceItems?.[0]?.companyGodownId || st.companyGodownId || st.sourceItems?.[0]?.sourceGodownId;
          }
        }
        if (!candidate && prog.knittingDetails?.godownId) {
          candidate = prog.knittingDetails.godownId;
        }

        // Verify if candidate is a company godown; if not, fallback to first active company godown
        let companyGodownIdToSet: any = undefined;
        if (candidate) {
          const gDoc = await GodownModel.findById(candidate);
          if (gDoc && gDoc.type === GodownType.COMPANY_GODOWN) {
            companyGodownIdToSet = gDoc._id;
          }
        }

        if (!companyGodownIdToSet) {
          const firstCompany = await GodownModel.findOne({
            type: GodownType.COMPANY_GODOWN,
            isActive: true,
            isDeleted: false,
          });
          if (firstCompany) {
            companyGodownIdToSet = firstCompany._id;
          }
        }

        if (companyGodownIdToSet) {
          prog.companyGodownId = companyGodownIdToSet;
          await prog.save();
          updatedCount++;
        }
      }

      if (updatedCount > 0) {
        this.logger.info(`Backfilled companyGodownId for ${updatedCount} ProcessProgram documents.`);
      }
    } catch (err) {
      this.logger.warn(`Could not backfill ProcessProgram companyGodownId: ${err}`);
    }
  }

  private async sanitizeGodownStockDecimals() {
    try {
      const stocks = await GodownStockModel.find({ isDeleted: false });
      let fixedCount = 0;
      for (const s of stocks) {
        let needsUpdate = false;
        const updateFields: any = {};
        if (s.uomQuantity !== undefined && s.uomQuantity !== null) {
          const roundedUom = roundQuantity(s.uomQuantity);
          if (s.uomQuantity !== roundedUom) {
            updateFields.uomQuantity = roundedUom;
            needsUpdate = true;
          }
        }
        if (s.currentStock !== undefined && s.currentStock !== null) {
          const roundedStock = roundQuantity(s.currentStock);
          if (s.currentStock !== roundedStock) {
            updateFields.currentStock = roundedStock;
            needsUpdate = true;
          }
        }
        if (s.initialStock !== undefined && s.initialStock !== null) {
          const roundedInitial = roundQuantity(s.initialStock);
          if (s.initialStock !== roundedInitial) {
            updateFields.initialStock = roundedInitial;
            needsUpdate = true;
          }
        }
        if (s.rate !== undefined && s.rate !== null) {
          const roundedRate = roundAmount(s.rate);
          if (s.rate !== roundedRate) {
            updateFields.rate = roundedRate;
            needsUpdate = true;
          }
        }
        if (needsUpdate) {
          await GodownStockModel.updateOne({ _id: s._id }, { $set: updateFields });
          fixedCount++;
        }
      }
      if (fixedCount > 0) {
        this.logger.info(`Sanitized decimal places on ${fixedCount} godown stock records.`);
      }
    } catch (err) {
      this.logger.warn(`Could not sanitize godown stock decimals: ${err}`);
    }
  }

  private async reconcileItemStocks() {
    try {
      const stockAggregates = await GodownStockModel.aggregate([
        { $match: { isDeleted: false, isActive: true } },
        {
          $group: {
            _id: "$itemId",
            totalStock: { $sum: "$currentStock" },
          },
        },
      ]);
      const stockMap = new Map(stockAggregates.map((a: any) => [a._id.toString(), a.totalStock]));
      const allItems = await ItemModel.find({ isDeleted: false });
      for (const item of allItems) {
        const correctStock = roundQuantity(stockMap.get(item._id.toString()) ?? 0);
        if (item.currentStock !== correctStock) {
          await ItemModel.updateOne({ _id: item._id }, { $set: { currentStock: correctStock } });
        }
      }
    } catch (err) {
      this.logger.warn(`Could not reconcile item stocks: ${err}`);
    }
  }

  private async backfillPurchaseGodownStocks() {
    try {
      const purchases = await PurchaseModel.find({ isDeleted: false });
      let backfilledCount = 0;

      for (const p of purchases) {
        let modified = false;

        // Ensure purchase has companyGodownId
        if (!p.companyGodownId) {
          const candidateGodownId = p.godownId || (p.items && p.items[0]?.godownId);
          if (candidateGodownId) {
            p.companyGodownId = candidateGodownId;
            modified = true;
          }
        }

        if (p.items && p.items.length > 0) {
          for (const it of p.items) {
            if (!it.companyGodownId && p.companyGodownId) {
              it.companyGodownId = p.companyGodownId;
              modified = true;
            }

            if (!it.godownStockId && it.godownId && it.itemId) {
              const stockDoc = await GodownStockModel.create({
                godownId: it.godownId,
                companyGodownId: p.companyGodownId || it.godownId,
                itemId: it.itemId,
                dcNo: (it.dcNo || (it as any).batchNo || "").trim(),
                lotNo: (it.lotNo || "").trim(),
                currentStock: roundQuantity(it.actualQuantity || 0),
                initialStock: roundQuantity(it.actualQuantity || 0),
                rate: roundRate(it.rate || 0),
                amount: roundAmount(it.amount || 0),
                uomId: it.uomId,
                uomQuantity: roundQuantity(it.uomQuantity || 1),
                perId: it.perId,
                purchaseId: p._id,
                sourceType: StockSourceType.PURCHASE,
                isActive: true,
                isDeleted: false,
                createdBy: p.createdBy,
              });
              (it as any).godownStockId = stockDoc._id;
              modified = true;
              backfilledCount++;
            }
          }
        } else if (p.itemId && p.godownId && !(p as any).godownStockId) {
          const stockDoc = await GodownStockModel.create({
            godownId: p.godownId,
            companyGodownId: p.companyGodownId || p.godownId,
            itemId: p.itemId,
            dcNo: (p.dcNo || (p as any).batchNo || "").trim(),
            lotNo: (p.lotNo || "").trim(),
            currentStock: roundQuantity(p.actualQuantity || 0),
            initialStock: roundQuantity(p.actualQuantity || 0),
            rate: roundRate(p.rate || 0),
            amount: roundAmount(p.amount || 0),
            uomId: p.uomId,
            uomQuantity: roundQuantity(p.uomQuantity || 1),
            perId: p.perId,
            purchaseId: p._id,
            sourceType: StockSourceType.PURCHASE,
            isActive: true,
            isDeleted: false,
            createdBy: p.createdBy,
          });
          (p as any).godownStockId = stockDoc._id;
          modified = true;
          backfilledCount++;
        }

        if (modified) {
          await p.save();
        }
      }

      // Backfill any remaining GodownStock docs without companyGodownId
      const stocksWithoutCompany = await GodownStockModel.find({
        $or: [{ companyGodownId: { $exists: false } }, { companyGodownId: null }],
      });

      for (const st of stocksWithoutCompany) {
        await GodownStockModel.updateOne(
          { _id: st._id },
          { $set: { companyGodownId: st.godownId } }
        );
      }

      if (backfilledCount > 0) {
        this.logger.info(`Successfully backfilled ${backfilledCount} purchase stock items with GodownStock documents.`);
      }
    } catch (err) {
      this.logger.warn(`Could not backfill purchase godown stocks: ${err}`);
    }
  }
}
