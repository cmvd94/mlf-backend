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
import { UpdateStockTransferDTO } from "@/shared/dto/admin/stockTransferDTO";
import { ReqAdminDTO } from "@/shared/dto/admin/reqAdminDTO";
import { generateObjectId } from "@/shared/utils/generateObjectId";
import { compareAdminAndGodownLocation, validateStockModificationAccessWithFetch } from "@/shared/utils/godownQueryHelper";
import { getFinancialYearLabel, parseVoucherDate } from "@/shared/utils/formatUtils";
import { ErrorHandler } from "@/shared/utils/ErrorHandler";
import { AdminErrorStage } from "@/shared/constants/errorStage";
import { withTransaction } from "@/shared/utils/withTransaction";
import { ClientSession, Types } from "mongoose";
import { StockSourceType } from "@/domain/entities/admin/GodownStock";
import HttpException from "@/shared/exceptions/HttpException";
import { ERROR_CODES, ERROR_MESSAGES } from "@/shared/constants/errorCodesMessages";

@injectable()
export class UpdateStockTransferUseCase {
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

  async execute(id: string, dto: UpdateStockTransferDTO, reqAdmin: ReqAdminDTO) {
    try {
      const existingTransfer: any = await this.stockTransferRepository.getStockTransferById(id);
      if (!existingTransfer || existingTransfer.isDeleted) {
        throw new HttpException(404, "Stock transfer not found", ERROR_CODES.NOT_FOUND);
      }

      // Check access for existing transfer source and destination godowns
      for (const src of existingTransfer.sourceItems || []) {
        const sourceGodown = src.godownId;
        const ownerCompanyGodown = src.companyGodownId || sourceGodown;
        if (ownerCompanyGodown) {
          const canModify = await validateStockModificationAccessWithFetch(
            reqAdmin,
            ownerCompanyGodown,
            this.godownRepository
          );
          if (!canModify) {
            throw new HttpException(
              403,
              ERROR_MESSAGES.STOCK_MODIFICATION_DENIED,
              ERROR_CODES.GODOWN_ACCESS_DENIED
            );
          }
        }
        if (sourceGodown) {
          const hasAccess = compareAdminAndGodownLocation(reqAdmin, sourceGodown);
          if (!hasAccess) {
            throw new HttpException(403, ERROR_MESSAGES.GODOWN_ACCESS_DENIED, ERROR_CODES.GODOWN_ACCESS_DENIED);
          }
        }
      }

      for (const dest of existingTransfer.destinationItems || []) {
        const destGodown = dest.godownId;
        if (destGodown) {
          const hasAccess = compareAdminAndGodownLocation(reqAdmin, destGodown);
          if (!hasAccess) {
            throw new HttpException(403, "Access denied to destination godown", ERROR_CODES.GODOWN_ACCESS_DENIED);
          }
        }
      }

      const hasItemUpdates = dto.sourceItems !== undefined || dto.destinationItems !== undefined;

      if (!hasItemUpdates) {
        // Only metadata update (date, narration, isGst, generateDc)
        await withTransaction(async (session: ClientSession) => {
          const updateFields: any = {
            updatedBy: generateObjectId(reqAdmin.userId),
          };
          if (dto.date) {
            updateFields.date = parseVoucherDate(dto.date);
          }
          if (dto.narration !== undefined) {
            updateFields.narration = dto.narration.trim();
          }
          if (dto.isGst !== undefined) {
            updateFields.isGst = dto.isGst;
          }
          if (dto.generateDc !== undefined) {
            updateFields.generateDc = dto.generateDc;
          }

          const linkedDc: any = await this.deliveryChallanRepository.findByStockTransferId(existingTransfer._id, session);

          if (dto.generateDc === false) {
            if (linkedDc) {
              await this.deliveryChallanRepository.deleteDeliveryChallan(linkedDc._id, reqAdmin.userId, session);
            }
            updateFields.deliveryChallanId = null;
          } else if (linkedDc) {
            const dcUpdateData: any = {
              updatedBy: generateObjectId(reqAdmin.userId),
            };
            if (dto.date) dcUpdateData.date = parseVoucherDate(dto.date);
            if (dto.narration !== undefined) dcUpdateData.narration = dto.narration.trim();
            if (dto.isGst !== undefined) dcUpdateData.isGst = dto.isGst;

            await this.deliveryChallanRepository.updateDeliveryChallan(linkedDc._id, dcUpdateData, session);
          }

          await this.stockTransferRepository.updateStockTransfer(id, updateFields, session);
        });

        return await this.stockTransferRepository.getStockTransferById(id);
      }

      // Item updates: both sourceItems and destinationItems are required
      if (!dto.sourceItems || dto.sourceItems.length === 0) {
        throw new HttpException(400, "At least one source item is required for transfer", ERROR_CODES.VALIDATION_ERROR);
      }
      if (!dto.destinationItems || dto.destinationItems.length === 0) {
        throw new HttpException(400, "At least one destination item is required for transfer", ERROR_CODES.VALIDATION_ERROR);
      }

      // Check whether any existing destination batches have already been consumed
      const existingStockDocs = await this.godownStockRepository.findByStockTransferId(existingTransfer._id);
      for (const stock of existingStockDocs) {
        const initial = Number(stock.initialStock !== undefined ? stock.initialStock : stock.currentStock) || 0;
        if (Number(stock.currentStock) < initial) {
          const label = stock.dcNo || (stock as any).batchNo || "N/A";
          throw new HttpException(
            400,
            `Cannot update stock transfer because destination stock for DC "${label}" has already been transferred or consumed.`,
            ERROR_CODES.INSUFFICIENT_STOCK
          );
        }
      }

      // Map existing consumption per source batch to credit back during availability check
      const oldQtyByStockId = new Map<string, number>();
      const oldUomQtyByStockId = new Map<string, number>();
      for (const oldSrc of existingTransfer.sourceItems || []) {
        const oldStockId = (oldSrc.godownStockId?._id || oldSrc.godownStockId).toString();
        oldQtyByStockId.set(oldStockId, (oldQtyByStockId.get(oldStockId) || 0) + Number(oldSrc.quantity || 0));
        oldUomQtyByStockId.set(oldStockId, (oldUomQtyByStockId.get(oldStockId) || 0) + Number(oldSrc.uomQuantity || 0));
      }

      // 1. Validate new Source items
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

        const hasSourceAccess = compareAdminAndGodownLocation(reqAdmin, sourceGodown);
        if (!hasSourceAccess) {
          throw new HttpException(403, ERROR_MESSAGES.GODOWN_ACCESS_DENIED, ERROR_CODES.GODOWN_ACCESS_DENIED);
        }

        const requestedQty = Number(Number(src.quantity).toFixed(3));
        if (requestedQty <= 0) {
          throw new HttpException(400, "Source quantity must be greater than zero", ERROR_CODES.VALIDATION_ERROR);
        }

        const stockDocId = stockDoc._id.toString();
        const availableStockIncludingRevert = Number((Number(stockDoc.currentStock) + (oldQtyByStockId.get(stockDocId) || 0)).toFixed(3));

        const srcDcNo = (stockDoc.dcNo || stockDoc.batchNo || "").trim();
        const srcLotNo = (stockDoc.lotNo || "").trim();

        if (availableStockIncludingRevert < requestedQty) {
          throw new HttpException(
            400,
            `Insufficient stock for DC '${srcDcNo || "N/A"}'. Available: ${availableStockIncludingRevert}, Requested: ${requestedQty}`,
            ERROR_CODES.INSUFFICIENT_STOCK
          );
        }

        // Validate UOM quantity
        const availableUomStock = Number((Number(stockDoc.uomQuantity || 0) + (oldUomQtyByStockId.get(stockDocId) || 0)).toFixed(3));
        let sourceUomQty = 1;
        if (src.uomQuantity !== undefined) {
          const reqUomQty = Number(Number(src.uomQuantity).toFixed(3));
          if (reqUomQty <= 0) {
            throw new HttpException(400, "Source UOM quantity must be greater than zero", ERROR_CODES.VALIDATION_ERROR);
          }
          if (stockDoc.uomId && reqUomQty > availableUomStock) {
            throw new HttpException(
              400,
              `Insufficient UOM quantity for DC '${srcDcNo || "N/A"}'. Available: ${availableUomStock}, Requested: ${reqUomQty}`,
              ERROR_CODES.INSUFFICIENT_STOCK
            );
          }
          sourceUomQty = reqUomQty;
        } else if (stockDoc.uomQuantity !== undefined && stockDoc.uomQuantity > 0) {
          sourceUomQty = Number(Number(stockDoc.uomQuantity).toFixed(3));
        }

        totalSourceQuantity = Number((totalSourceQuantity + requestedQty).toFixed(3));

        const sourceItemId = (stockDoc.itemId?._id || stockDoc.itemId).toString();
        const sourceGodownId = (sourceGodown._id || sourceGodown).toString();
        const companyGodownId = (ownerCompanyGodown._id || ownerCompanyGodown).toString();

        const rawSourceUom = src.uomId || stockDoc.uomId;
        const sourceUomId = rawSourceUom ? ((rawSourceUom as any)._id || rawSourceUom).toString() : undefined;

        const rawSourcePer = src.perId || stockDoc.perId || stockDoc.itemId?.defaultPerId;
        const sourcePerId = rawSourcePer ? ((rawSourcePer as any)._id || rawSourcePer).toString() : undefined;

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
          rate: src.rate !== undefined ? Number(src.rate) : (stockDoc.rate || 0),
        });
      }

      // 2. Validate new Destination items
      const preparedDestItems: any[] = [];
      let totalDestinationQuantity = 0;

      for (const dest of dto.destinationItems) {
        const destGodown = await this.godownRepository.findGodownById(dest.godownId);
        if (!destGodown || destGodown.isDeleted) {
          throw new HttpException(404, "Destination godown not found", ERROR_CODES.GODOWN_NOT_FOUND);
        }
        if (!destGodown.isActive) {
          throw new HttpException(400, "Destination godown is inactive", ERROR_CODES.GODOWN_INACTIVE);
        }

        const hasDestAccess = compareAdminAndGodownLocation(reqAdmin, destGodown);
        if (!hasDestAccess) {
          throw new HttpException(403, "Access denied to destination godown", ERROR_CODES.GODOWN_ACCESS_DENIED);
        }

        const destItem: any = await this.itemRepository.getItemById(dest.itemId);
        if (!destItem || !destItem.isActive) {
          throw new HttpException(404, "Destination item not found or inactive", ERROR_CODES.ITEM_NOT_FOUND);
        }

        const destUomRaw = dest.uomId || destItem.defaultUomId;
        const uomId = destUomRaw ? ((destUomRaw as any)._id || destUomRaw).toString() : undefined;
        const uomQuantity = dest.uomQuantity !== undefined ? Number(Number(dest.uomQuantity).toFixed(3)) : 1;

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
          rate: dest.rate !== undefined ? Number(Number(dest.rate).toFixed(2)) : 0,
        });
      }

      // 3. Atomically execute reversion of old transfer and application of new transfer
      await withTransaction(async (session: ClientSession) => {
        // A. Revert old destination
        for (const dest of existingTransfer.destinationItems || []) {
          const destItemId = (dest.itemId?._id || dest.itemId).toString();
          const destQty = Number(Number(dest.quantity || 0).toFixed(3));
          await this.itemRepository.adjustStockQuantity(destItemId, -destQty, session);
        }
        await this.godownStockRepository.deleteByStockTransferId(existingTransfer._id, reqAdmin.userId, session);

        // B. Revert old source
        for (const src of existingTransfer.sourceItems || []) {
          const srcStockId = (src.godownStockId?._id || src.godownStockId).toString();
          const srcItemId = (src.itemId?._id || src.itemId).toString();
          const srcQty = Number(Number(src.quantity || 0).toFixed(3));
          const srcUomQty = Number(Number(src.uomQuantity || 0).toFixed(3));

          await this.godownStockRepository.increaseStock(srcStockId, srcQty, reqAdmin.userId, session, srcUomQty);
          await this.itemRepository.adjustStockQuantity(srcItemId, srcQty, session);
        }

        // C. Apply new source deductions
        const calculatedSourceItems: any[] = [];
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

        // D. Apply new destination batches
        const calculatedDestinationItems: any[] = [];
        const primaryCompanyGodownId = preparedSourceItems[0]?.companyGodownId;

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
              stockTransferId: existingTransfer._id,
              sourceType: StockSourceType.TRANSFER,
              createdBy: reqAdmin.userId,
              updatedBy: reqAdmin.userId,
            },
            session
          );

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

        // E. Sync or Update linked DeliveryChallan
        const linkedDc: any = await this.deliveryChallanRepository.findByStockTransferId(existingTransfer._id, session);
        let deliveryChallanId: Types.ObjectId | null | undefined = existingTransfer.deliveryChallanId;

        const shouldGenerateDc = dto.generateDc !== undefined
          ? dto.generateDc
          : (existingTransfer.generateDc !== false && !!linkedDc);

        if (dto.generateDc === false) {
          if (linkedDc) {
            await this.deliveryChallanRepository.deleteDeliveryChallan(linkedDc._id, reqAdmin.userId, session);
          }
          deliveryChallanId = null;
        } else if (shouldGenerateDc) {
          const sourceGodownDoc = await this.godownRepository.findGodownById(preparedSourceItems[0].sourceGodownId);
          const primaryDest = preparedDestItems[0];
          const destGodownDoc = primaryDest.destGodownDoc;

          const dcDate = dto.date ? parseVoucherDate(dto.date) : existingTransfer.date;
          const dcFinancialYear = getFinancialYearLabel(dcDate);

          let dcNumber = primaryDest.dcNo;
          if (!dcNumber) {
            if (linkedDc?.dcNumber) {
              dcNumber = linkedDc.dcNumber;
            } else {
              for (let attempt = 0; attempt < 50; attempt++) {
                const counter = await this.counterRepository.getNextSequence("DELIVERY_CHALLAN_NUMBER", this.logger, session);
                const candidate = `DC_${counter.toString().padStart(4, "0")}`;
                const existsInFy = await this.deliveryChallanRepository.existsProgramNumberInFinancialYear(
                  candidate,
                  dcDate,
                  linkedDc?._id,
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
                  `Unable to generate unique Delivery Challan number in financial year ${dcFinancialYear}`,
                  ERROR_CODES.DC_NUMBER_ALREADY_EXISTS
                );
              }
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
              destinationBatchNo: dest.dcNo,
            });
          }

          const dcData: any = {
            type: ProcessProgramType.DELIVERY_CHALLAN,
            companyGodownId: preparedSourceItems[0]?.companyGodownId || sourceGodownDoc?._id,
            programNumber: dcNumber,
            dcNumber,
            date: dcDate,
            financialYear: dcFinancialYear,
            isGst: dto.isGst !== undefined ? dto.isGst : (existingTransfer.isGst ?? false),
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
            narration: dto.narration !== undefined ? dto.narration.trim() : existingTransfer.narration,
            updatedBy: generateObjectId(reqAdmin.userId),
          };

          if (linkedDc) {
            await this.deliveryChallanRepository.updateDeliveryChallan(linkedDc._id, dcData, session);
            deliveryChallanId = linkedDc._id;
          } else {
            const challanObjectId = generateObjectId();
            await this.deliveryChallanRepository.createDeliveryChallan(
              {
                _id: challanObjectId,
                ...dcData,
                stockTransferId: existingTransfer._id,
                vehicleNo: "",
                isActive: true,
                createdBy: generateObjectId(reqAdmin.userId) as any,
              },
              session
            );
            deliveryChallanId = challanObjectId;
          }
        }

        // F. Update StockTransfer voucher document
        const updateData: any = {
          date: dto.date ? parseVoucherDate(dto.date) : existingTransfer.date,
          sourceItems: calculatedSourceItems,
          destinationItems: calculatedDestinationItems,
          totalSourceQuantity,
          totalDestinationQuantity,
          narration: dto.narration !== undefined ? dto.narration.trim() : existingTransfer.narration,
          isGst: dto.isGst !== undefined ? dto.isGst : (existingTransfer.isGst ?? false),
          generateDc: shouldGenerateDc,
          deliveryChallanId,
          processProgramId: deliveryChallanId,
          updatedBy: generateObjectId(reqAdmin.userId),
        };

        await this.stockTransferRepository.updateStockTransfer(existingTransfer._id, updateData, session);
      });

      return await this.stockTransferRepository.getStockTransferById(id);
    } catch (error) {
      ErrorHandler.handleError(error, AdminErrorStage.StockTransferUseCase, this.logger);
    }
  }
}
