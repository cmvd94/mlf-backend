import { inject, injectable } from "tsyringe";
import { Logger } from "winston";
import { PurchaseModel } from "@/domain/entities/admin/Purchase";
import { GodownStockModel, StockSourceType } from "@/domain/entities/admin/GodownStock";
import { GodownModel, GodownType } from "@/domain/entities/admin/Godown";
import { ItemModel } from "@/domain/entities/admin/Item";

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
    this.logger.info("Server initialization tasks completed.");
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
        const correctStock = stockMap.get(item._id.toString()) ?? 0;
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
                currentStock: it.actualQuantity || 0,
                initialStock: it.actualQuantity || 0,
                rate: it.rate || 0,
                amount: it.amount || 0,
                uomId: it.uomId,
                uomQuantity: it.uomQuantity || 1,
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
            currentStock: p.actualQuantity || 0,
            initialStock: p.actualQuantity || 0,
            rate: p.rate || 0,
            amount: p.amount || 0,
            uomId: p.uomId,
            uomQuantity: p.uomQuantity || 1,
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
