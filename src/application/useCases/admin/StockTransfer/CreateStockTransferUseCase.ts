import { inject, injectable } from "tsyringe";
import { Logger } from "winston";
import { StockTransferRepository } from "@/infrastructure/repositories/admin/StockTransferRepository";
import { GodownStockRepository } from "@/infrastructure/repositories/admin/GodownStockRepository";
import { ItemRepository } from "@/infrastructure/repositories/admin/ItemRepository";
import { GodownRepository } from "@/infrastructure/repositories/admin/GodownRepository";
import { UomRepository } from "@/infrastructure/repositories/admin/UomRepository";
import { PerUnitRepository } from "@/infrastructure/repositories/admin/PerUnitRepository";
import { CounterRepository } from "@/infrastructure/repositories/common/CounterRepository";
import { DeliveryChallanRepository } from "@/infrastructure/repositories/admin/DeliveryChallanRepository";
import { ProcessProgramType } from "@/domain/entities/admin/ProcessProgram";
import { CreateStockTransferDTO } from "@/shared/dto/admin/stockTransferDTO";
import { ReqAdminDTO } from "@/shared/dto/admin/reqAdminDTO";
import { generateObjectId } from "@/shared/utils/generateObjectId";
import { compareAdminAndGodownLocation, validateStockModificationAccess, validateStockModificationAccessWithFetch } from "@/shared/utils/godownQueryHelper";
import { getFinancialYearLabel, parseVoucherDate } from "@/shared/utils/formatUtils";
import { ErrorHandler } from "@/shared/utils/ErrorHandler";
import { AdminErrorStage } from "@/shared/constants/errorStage";
import { withTransaction } from "@/shared/utils/withTransaction";
import { ClientSession } from "mongoose";
import { StockSourceType } from "@/domain/entities/admin/GodownStock";
import HttpException from "@/shared/exceptions/HttpException";
import { ERROR_CODES, ERROR_MESSAGES } from "@/shared/constants/errorCodesMessages";

@injectable()
export class CreateStockTransferUseCase {
  constructor(
    @inject(StockTransferRepository) private stockTransferRepository: StockTransferRepository,
    @inject(GodownStockRepository) private godownStockRepository: GodownStockRepository,
    @inject(ItemRepository) private itemRepository: ItemRepository,
    @inject(GodownRepository) private godownRepository: GodownRepository,
    @inject(UomRepository) private uomRepository: UomRepository,
    @inject(PerUnitRepository) private perUnitRepository: PerUnitRepository,
    @inject(CounterRepository) private counterRepository: CounterRepository,
    @inject(DeliveryChallanRepository) private deliveryChallanRepository: DeliveryChallanRepository,
    @inject("AdminLogger") private logger: Logger
  ) {}

  async execute(dto: CreateStockTransferDTO, reqAdmin: ReqAdminDTO) {
    try {
      if (!dto.sourceItems || dto.sourceItems.length === 0) {
        throw new HttpException(400, "At least one source item is required for transfer", ERROR_CODES.VALIDATION_ERROR);
      }
      if (!dto.destinationItems || dto.destinationItems.length === 0) {
        throw new HttpException(400, "At least one destination item is required for transfer", ERROR_CODES.VALIDATION_ERROR);
      }

      const transferObjectId = generateObjectId();

      // 1. Validate Source (Consumption) items
      const preparedSourceItems: any[] = [];
      let totalSourceQuantity = 0;

      for (const src of dto.sourceItems) {
        const stockDoc: any = await this.godownStockRepository.findById(src.godownStockId);
        if (!stockDoc || stockDoc.isDeleted) {
          throw new HttpException(404, "Source stock batch not found", ERROR_CODES.NOT_FOUND);
        }

        const sourceGodown = stockDoc.godownId;
        if (!sourceGodown || !sourceGodown.isActive) {
          throw new HttpException(400, "Source godown is inactive or not found", ERROR_CODES.GODOWN_INACTIVE);
        }

        // Validate stock modification permission on the company godown that owns this stock
        const ownerCompanyGodown = stockDoc.companyGodownId || sourceGodown;
        const canModifyStock = await validateStockModificationAccessWithFetch(
          reqAdmin,
          ownerCompanyGodown,
          this.godownRepository
        );
        if (!canModifyStock) {
          throw new HttpException(
            403,
            ERROR_MESSAGES.STOCK_MODIFICATION_DENIED,
            ERROR_CODES.GODOWN_ACCESS_DENIED
          );
        }

        // Hierarchy and regional access check on source godown
        const hasSourceAccess = compareAdminAndGodownLocation(reqAdmin, sourceGodown);
        if (!hasSourceAccess) {
          throw new HttpException(403, ERROR_MESSAGES.GODOWN_ACCESS_DENIED, ERROR_CODES.GODOWN_ACCESS_DENIED);
        }

        const requestedQty = Number(Number(src.quantity).toFixed(3));
        if (requestedQty <= 0) {
          throw new HttpException(400, "Source quantity must be greater than zero", ERROR_CODES.VALIDATION_ERROR);
        }

        const srcDcNo = (stockDoc.dcNo || stockDoc.batchNo || "").trim();
        const srcLotNo = (stockDoc.lotNo || "").trim();

        if (Number(stockDoc.currentStock) < requestedQty) {
          throw new HttpException(
            400,
            `Insufficient stock for DC '${srcDcNo || "N/A"}'. Available: ${stockDoc.currentStock}, Requested: ${requestedQty}`,
            ERROR_CODES.INSUFFICIENT_STOCK
          );
        }

        // Validate UOM quantity
        let sourceUomQty = 1;
        if (src.uomQuantity !== undefined) {
          const requestedUomQty = Number(Number(src.uomQuantity).toFixed(3));
          if (requestedUomQty <= 0) {
            throw new HttpException(400, "Source UOM quantity must be greater than zero", ERROR_CODES.VALIDATION_ERROR);
          }
          if (stockDoc.uomQuantity !== undefined && stockDoc.uomQuantity > 0 && requestedUomQty > Number(stockDoc.uomQuantity)) {
            throw new HttpException(
              400,
              `Insufficient UOM quantity for DC '${srcDcNo || "N/A"}'. Available: ${stockDoc.uomQuantity}, Requested: ${requestedUomQty}`,
              ERROR_CODES.INSUFFICIENT_STOCK
            );
          }
          sourceUomQty = requestedUomQty;
        } else if (stockDoc.uomQuantity !== undefined && stockDoc.uomQuantity > 0) {
          sourceUomQty = Number(Number(stockDoc.uomQuantity).toFixed(3));
        }

        totalSourceQuantity = Number((totalSourceQuantity + requestedQty).toFixed(3));

        const sourceItemId = (stockDoc.itemId?._id || stockDoc.itemId).toString();
        const sourceGodownId = (sourceGodown._id || sourceGodown).toString();
        const companyGodownId = (ownerCompanyGodown._id || ownerCompanyGodown).toString();

        // Resolve source UOM: allow selection or default to batch UOM
        const rawSourceUom = src.uomId || stockDoc.uomId;
        const sourceUomId = rawSourceUom ? ((rawSourceUom as any)._id || rawSourceUom).toString() : undefined;

        // Resolve source Per Unit: allow selection or default to batch/item perUnit
        const rawSourcePer = src.perId || stockDoc.perId || stockDoc.itemId?.defaultPerId;
        const sourcePerId = rawSourcePer ? ((rawSourcePer as any)._id || rawSourcePer).toString() : undefined;

        // Resolve rate from input, stock batch, purchase, or item standard rate
        let sourceRate = Number(src.rate) || Number(stockDoc.rate) || 0;
        if (sourceRate <= 0 && stockDoc.purchaseId?.items) {
          const pItem = stockDoc.purchaseId.items.find((it: any) =>
            (it.dcNo && it.dcNo.trim() === srcDcNo) ||
            (it.batchNo && it.batchNo.trim() === srcDcNo) ||
            (it.itemId && it.itemId.toString() === sourceItemId)
          );
          if (pItem) sourceRate = Number(pItem.rate) || 0;
        }
        if (sourceRate <= 0 && stockDoc.itemId?.standardRate) {
          sourceRate = Number(stockDoc.itemId.standardRate) || 0;
        }

        preparedSourceItems.push({
          stockDocId: stockDoc._id,
          sourceItemId,
          sourceGodownId,
          companyGodownId,
          dcNo: srcDcNo,
          lotNo: srcLotNo,
          requestedQty,
          uomId: sourceUomId,
          uomQuantity: sourceUomQty,
          perId: sourcePerId,
          rate: sourceRate,
        });
      }

      // 2. Validate Destination (Production / Movement) items
      const preparedDestItems: any[] = [];
      let totalDestinationQuantity = 0;

      for (const dest of dto.destinationItems) {
        // Destination godown verification
        const destGodown = await this.godownRepository.findGodownById(dest.godownId);
        if (!destGodown || destGodown.isDeleted) {
          throw new HttpException(404, "Destination godown not found", ERROR_CODES.GODOWN_NOT_FOUND);
        }
        if (!destGodown.isActive) {
          throw new HttpException(400, "Destination godown is inactive", ERROR_CODES.GODOWN_INACTIVE);
        }

        // Hierarchy access check on destination godown
        const hasDestAccess = compareAdminAndGodownLocation(reqAdmin, destGodown);
        if (!hasDestAccess) {
          throw new HttpException(403, "Access denied to destination godown", ERROR_CODES.GODOWN_ACCESS_DENIED);
        }

        // Destination item verification
        const destItem: any = await this.itemRepository.getItemById(dest.itemId);
        if (!destItem || !destItem.isActive) {
          throw new HttpException(404, "Destination item not found or inactive", ERROR_CODES.ITEM_NOT_FOUND);
        }

        // Resolve UOM & UOM quantity safely from input or item defaults
        const destUomRaw = dest.uomId || destItem.defaultUomId;
        const uomId = destUomRaw ? ((destUomRaw as any)._id || destUomRaw).toString() : undefined;
        const uomQuantity = dest.uomQuantity !== undefined ? Number(Number(dest.uomQuantity).toFixed(3)) : 1;

        // Resolve Per Unit safely from input or item defaults
        const destPerRaw = dest.perId || destItem.defaultPerId;
        const perId = destPerRaw ? ((destPerRaw as any)._id || destPerRaw).toString() : undefined;

        const destQty = Number(Number(dest.quantity).toFixed(3));
        if (destQty <= 0) {
          throw new HttpException(400, "Destination quantity must be greater than zero", ERROR_CODES.VALIDATION_ERROR);
        }

        totalDestinationQuantity = Number((totalDestinationQuantity + destQty).toFixed(3));

        const newDcNo = (dest.dcNo || dest.batchNo || "").trim();
        const newLotNo = (dest.lotNo || "").trim();
        if (!newDcNo) {
          throw new HttpException(400, "Destination DC number is required", ERROR_CODES.VALIDATION_ERROR);
        }

        let destRate = Number(Number(dest.rate || 0).toFixed(2));
        if (destRate <= 0) {
          destRate = preparedSourceItems[0]?.rate || Number(destItem.standardRate) || 0;
        }

        preparedDestItems.push({
          destGodownId: destGodown._id,
          destGodownDoc: destGodown,
          destItemId: destItem._id,
          destItemName: destItem.name,
          destItemHsn: destItem.hsnCode || "",
          dcNo: newDcNo,
          lotNo: newLotNo,
          destQty,
          uomId,
          uomQuantity,
          perId,
          rate: destRate,
        });
      }

      const shouldGenerateDc = dto.generateDc !== false;

      // 3. Atomically execute all inventory adjustments and transfer creation inside a transaction
      await withTransaction(async (session: ClientSession) => {
        const calculatedSourceItems: any[] = [];
        const calculatedDestinationItems: any[] = [];

        // Deduct source stock
        for (const src of preparedSourceItems) {
          const updatedStock = await this.godownStockRepository.decreaseStock(
            src.stockDocId,
            src.requestedQty,
            reqAdmin.userId,
            session,
            src.uomQuantity
          );
          if (!updatedStock) {
            throw new HttpException(
              400,
              `Could not deduct stock for DC '${src.dcNo || "N/A"}'. Stock may have changed.`,
              ERROR_CODES.INSUFFICIENT_STOCK
            );
          }

          // Adjust aggregate source item stock
          await this.itemRepository.adjustStockQuantity(src.sourceItemId, -src.requestedQty, session);

          calculatedSourceItems.push({
            godownStockId: src.stockDocId,
            itemId: generateObjectId(src.sourceItemId),
            godownId: generateObjectId(src.sourceGodownId),
            companyGodownId: generateObjectId(src.companyGodownId),
            dcNo: src.dcNo,
            lotNo: src.lotNo,
            quantity: src.requestedQty,
            rate: src.rate,
            uomId: src.uomId ? generateObjectId(src.uomId) : undefined,
            uomQuantity: src.uomQuantity,
            perId: src.perId ? generateObjectId(src.perId) : undefined,
          });
        }

        const primaryCompanyGodownId = preparedSourceItems[0]?.companyGodownId;

        // Create destination batch stocks and increase aggregate item stock
        for (const dest of preparedDestItems) {
          const destCompanyGodownId = primaryCompanyGodownId
            ? generateObjectId(primaryCompanyGodownId)
            : dest.destGodownId;

          const createdBatchDoc = await this.godownStockRepository.createBatchStock(
            {
              godownId: dest.destGodownId,
              companyGodownId: destCompanyGodownId,
              itemId: dest.destItemId,
              dcNo: dest.dcNo,
              lotNo: dest.lotNo,
              currentStock: dest.destQty,
              initialStock: dest.destQty,
              rate: dest.rate,
              uomId: dest.uomId ? generateObjectId(dest.uomId) : undefined,
              uomQuantity: dest.uomQuantity,
              perId: dest.perId ? generateObjectId(dest.perId) : undefined,
              stockTransferId: transferObjectId,
              sourceType: StockSourceType.TRANSFER,
              createdBy: reqAdmin.userId,
              updatedBy: reqAdmin.userId,
            },
            session
          );

          // Adjust aggregate destination item stock
          await this.itemRepository.adjustStockQuantity(dest.destItemId.toString(), dest.destQty, session);

          calculatedDestinationItems.push({
            itemId: dest.destItemId,
            godownId: dest.destGodownId,
            companyGodownId: destCompanyGodownId,
            dcNo: dest.dcNo,
            lotNo: dest.lotNo,
            quantity: dest.destQty,
            rate: dest.rate,
            uomId: dest.uomId ? generateObjectId(dest.uomId) : undefined,
            uomQuantity: dest.uomQuantity,
            perId: dest.perId ? generateObjectId(dest.perId) : undefined,
            destinationGodownStockId: createdBatchDoc._id,
          });
        }

        // Generate sequential Transfer Voucher number within transaction
        const seq = await this.counterRepository.getNextSequence("STOCK_TRANSFER_NUMBER", this.logger, session);
        const transferNumber = `ST_${seq.toString().padStart(4, "0")}`;

        let deliveryChallanId: any = undefined;

        // If generateDc is true, generate DeliveryChallan document
        const voucherDate = parseVoucherDate(dto.date);
        const financialYear = getFinancialYearLabel(voucherDate);

        if (shouldGenerateDc) {
          const sourceGodownDoc = await this.godownRepository.findGodownById(preparedSourceItems[0].sourceGodownId);
          const primaryDest = preparedDestItems[0];
          const destGodownDoc = primaryDest.destGodownDoc || await this.godownRepository.findGodownById(primaryDest.destGodownId);

          let dcNumber = (primaryDest.dcNo || "").trim();
          if (!dcNumber) {
            for (let attempt = 0; attempt < 50; attempt++) {
              const dcSeq = await this.counterRepository.getNextSequence("DELIVERY_CHALLAN_NUMBER", this.logger, session);
              const candidate = `DC_${dcSeq.toString().padStart(4, "0")}`;
              const existsInFy = await this.deliveryChallanRepository.existsProgramNumberInFinancialYear(
                candidate,
                voucherDate,
                undefined,
                session
              );
              if (!existsInFy) {
                dcNumber = candidate;
                break;
              }
            }
            if (!dcNumber) {
              throw new HttpException(
                409,
                `Unable to generate unique Delivery Challan number in financial year ${financialYear}`,
                ERROR_CODES.DC_NUMBER_ALREADY_EXISTS
              );
            }
          }

          let totalDcQuantity = 0;
          let totalDcUomQuantity = 0;
          const dcItems: any[] = [];

          for (const dest of preparedDestItems) {
            totalDcQuantity += dest.destQty;
            if (dest.uomQuantity > 0) totalDcUomQuantity += dest.uomQuantity;

            let uomSymbol = "";
            if (dest.uomId) {
              const uomDoc: any = await this.uomRepository.getUomById(dest.uomId);
              if (uomDoc) uomSymbol = uomDoc.symbol || uomDoc.name || "";
            }

            let perSymbol = "";
            if (dest.perId) {
              const perDoc: any = await this.perUnitRepository.getPerUnitById(dest.perId);
              if (perDoc) perSymbol = perDoc.symbol || perDoc.name || "";
            }

            dcItems.push({
              itemId: dest.destItemId,
              itemName: dest.destItemName || "Item",
              hsnCode: dest.destItemHsn || "",
              uomId: dest.uomId ? generateObjectId(dest.uomId) : undefined,
              uomSymbol,
              uomQuantity: dest.uomQuantity,
              quantity: dest.destQty,
              rate: dest.rate,
              perId: dest.perId ? generateObjectId(dest.perId) : undefined,
              perSymbol,
              amount: dest.destQty * dest.rate,
            });
          }

          const challanObjectId = generateObjectId();
          const primaryCompanyGodownId =
            preparedSourceItems[0]?.companyGodownId || sourceGodownDoc?._id;
          await this.deliveryChallanRepository.createDeliveryChallan(
            {
              _id: challanObjectId,
              type: ProcessProgramType.DELIVERY_CHALLAN,
              companyGodownId: primaryCompanyGodownId,
              programNumber: dcNumber,
              dcNumber,
              date: voucherDate,
              financialYear,
              isGst: Boolean(dto.isGst),
              stockTransferId: transferObjectId,
              consignor: {
                godownId: generateObjectId(preparedSourceItems[0].sourceGodownId),
                name: sourceGodownDoc?.name || "Source Godown",
                address: sourceGodownDoc?.address || "",
                state: sourceGodownDoc?.state || "TAMILNADU",
                gstin: sourceGodownDoc?.gstin || "",
                phone: sourceGodownDoc?.phoneNumber || "",
              },
              consignee: {
                godownId: generateObjectId(primaryDest.destGodownId),
                name: destGodownDoc?.name || "Destination Godown",
                address: destGodownDoc?.address || "",
                state: destGodownDoc?.state || "TAMILNADU",
                gstin: destGodownDoc?.gstin || "",
                phone: destGodownDoc?.phoneNumber || "",
              },
              items: dcItems,
              totalQuantity: totalDcQuantity,
              totalUomQuantity: totalDcUomQuantity,
              narration: dto.narration?.trim() || "",
              vehicleNo: "",
              isActive: true,
              createdBy: generateObjectId(reqAdmin.userId) as any,
            },
            session
          );

          deliveryChallanId = challanObjectId;
        }

        // Create StockTransfer voucher (quantity-only for stock transfers)
        await this.stockTransferRepository.createStockTransfer(
          {
            _id: transferObjectId,
            transferNumber,
            date: voucherDate,
            sourceItems: calculatedSourceItems,
            destinationItems: calculatedDestinationItems,
            totalSourceQuantity,
            totalDestinationQuantity,
            narration: dto.narration?.trim() || "",
            isGst: Boolean(dto.isGst),
            deliveryChallanId,
            processProgramId: deliveryChallanId,
            generateDc: shouldGenerateDc,
            isActive: true,
            createdBy: generateObjectId(reqAdmin.userId) as any,
          },
          session
        );
      });

      return await this.stockTransferRepository.getStockTransferById(transferObjectId);
    } catch (error) {
      ErrorHandler.handleError(error, AdminErrorStage.StockTransferUseCase, this.logger);
    }
  }
}
