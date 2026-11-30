import { inject, injectable } from "tsyringe";
import { Logger } from "winston";
import { ProformaInvoiceRepository } from "@/infrastructure/repositories/admin/ProformaInvoiceRepository";
import { SalesTypeRepository } from "@/infrastructure/repositories/admin/SalesTypeRepository";
import { GodownStockRepository } from "@/infrastructure/repositories/admin/GodownStockRepository";
import { ItemRepository } from "@/infrastructure/repositories/admin/ItemRepository";
import { GodownRepository } from "@/infrastructure/repositories/admin/GodownRepository";
import { PartyRepository } from "@/infrastructure/repositories/admin/PartyRepository";
import { UomRepository } from "@/infrastructure/repositories/admin/UomRepository";
import { PerUnitRepository } from "@/infrastructure/repositories/admin/PerUnitRepository";
import { UpdateProformaInvoiceDTO } from "@/shared/dto/admin/proformaInvoiceDTO";
import { ReqAdminDTO } from "@/shared/dto/admin/reqAdminDTO";
import { generateObjectId } from "@/shared/utils/generateObjectId";
import { compareAdminAndGodownLocation, validateStockModificationAccessWithFetch } from "@/shared/utils/godownQueryHelper";
import { parseVoucherDate } from "@/shared/utils/formatUtils";
import { ErrorHandler } from "@/shared/utils/ErrorHandler";
import { AdminErrorStage } from "@/shared/constants/errorStage";
import { FINANCIAL_CONFIG } from "@/shared/constants/financialConfig";
import HttpException from "@/shared/exceptions/HttpException";
import { ERROR_CODES, ERROR_MESSAGES } from "@/shared/constants/errorCodesMessages";

@injectable()
export class UpdateProformaInvoiceUseCase {
  constructor(
    @inject(ProformaInvoiceRepository) private proformaInvoiceRepository: ProformaInvoiceRepository,
    @inject(SalesTypeRepository) private salesTypeRepository: SalesTypeRepository,
    @inject(GodownStockRepository) private godownStockRepository: GodownStockRepository,
    @inject(ItemRepository) private itemRepository: ItemRepository,
    @inject(GodownRepository) private godownRepository: GodownRepository,
    @inject(PartyRepository) private partyRepository: PartyRepository,
    @inject(UomRepository) private uomRepository: UomRepository,
    @inject(PerUnitRepository) private perUnitRepository: PerUnitRepository,
    @inject("AdminLogger") private logger: Logger
  ) {}

  async execute(id: string, dto: UpdateProformaInvoiceDTO, reqAdmin: ReqAdminDTO) {
    try {
      const existingPI: any = await this.proformaInvoiceRepository.getProformaInvoiceById(id);
      if (!existingPI || existingPI.isDeleted) {
        throw new HttpException(404, ERROR_MESSAGES.PROFORMA_INVOICE_NOT_FOUND, ERROR_CODES.PROFORMA_INVOICE_NOT_FOUND);
      }

      // Check access for existing proforma invoice's company godown and item godowns
      const currentCompanyGodown = existingPI.companyGodownId;
      if (currentCompanyGodown) {
        const canModify = await validateStockModificationAccessWithFetch(
          reqAdmin,
          currentCompanyGodown,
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

      for (const it of existingPI.items || []) {
        const itGodown = it.godownId;
        if (itGodown) {
          const hasAccess = compareAdminAndGodownLocation(reqAdmin, itGodown);
          if (!hasAccess) {
            throw new HttpException(403, ERROR_MESSAGES.GODOWN_ACCESS_DENIED, ERROR_CODES.GODOWN_ACCESS_DENIED);
          }
        }
      }

      let salesTypeId = existingPI.salesTypeId?._id || existingPI.salesTypeId;
      if (dto.salesTypeId) {
        const salesType = await this.salesTypeRepository.getSalesTypeById(dto.salesTypeId);
        if (!salesType || !salesType.isActive) {
          throw new HttpException(404, ERROR_MESSAGES.SALES_TYPE_NOT_FOUND, ERROR_CODES.SALES_TYPE_NOT_FOUND);
        }
        salesTypeId = generateObjectId(dto.salesTypeId);
      }

      const hasItemUpdates = dto.items !== undefined;

      // Metadata-only update
      if (!hasItemUpdates) {
        const updateFields: any = {
          updatedBy: generateObjectId(reqAdmin.userId),
        };

        if (dto.date) {
          updateFields.date = parseVoucherDate(dto.date);
        }
        if (dto.salesTypeId) {
          updateFields.salesTypeId = salesTypeId;
        }
        if (dto.partyId) {
          const party = await this.partyRepository.getPartyById(dto.partyId);
          if (!party || !party.isActive) {
            throw new HttpException(404, ERROR_MESSAGES.PARTY_NOT_FOUND, ERROR_CODES.PARTY_NOT_FOUND);
          }
          updateFields.partyId = generateObjectId(dto.partyId);
        }
        if (dto.invoiceNo !== undefined) {
          updateFields.invoiceNo = dto.invoiceNo.trim();
        }
        if (dto.dcNo !== undefined) {
          updateFields.dcNo = dto.dcNo.trim();
        }
        if (dto.companyGodownId) {
          const companyGodown = await this.godownRepository.findGodownById(dto.companyGodownId);
          if (!companyGodown || !companyGodown.isActive) {
            throw new HttpException(400, "Selected company godown is inactive or not found", ERROR_CODES.GODOWN_INACTIVE);
          }
          const canModify = await validateStockModificationAccessWithFetch(reqAdmin, companyGodown, this.godownRepository);
          if (!canModify) {
            throw new HttpException(403, ERROR_MESSAGES.STOCK_MODIFICATION_DENIED, ERROR_CODES.GODOWN_ACCESS_DENIED);
          }
          updateFields.companyGodownId = generateObjectId(dto.companyGodownId);
        }
        if (dto.notes !== undefined) {
          updateFields.notes = dto.notes.trim();
        }
        if (dto.narration !== undefined) {
          updateFields.narration = dto.narration.trim();
        }

        if (dto.isGstBill !== undefined || dto.gstPercentage !== undefined) {
          const isGstBill = dto.isGstBill !== undefined ? Boolean(dto.isGstBill) : existingPI.isGstBill;
          let gstPercentage = 0;
          let gstAmount = 0;
          let totalAmount = existingPI.subTotal;

          if (isGstBill) {
            gstPercentage =
              typeof dto.gstPercentage === "number" && dto.gstPercentage >= 0
                ? dto.gstPercentage
                : existingPI.gstPercentage || FINANCIAL_CONFIG.DEFAULT_GST_PERCENT;
            gstAmount = Number(((existingPI.subTotal * gstPercentage) / 100).toFixed(2));
            totalAmount = Number((existingPI.subTotal + gstAmount).toFixed(2));
          }

          updateFields.isGstBill = isGstBill;
          updateFields.gstPercentage = gstPercentage;
          updateFields.gstAmount = gstAmount;
          updateFields.totalAmount = totalAmount;
        }

        await this.proformaInvoiceRepository.updateProformaInvoice(id, updateFields);
        return await this.proformaInvoiceRepository.getProformaInvoiceById(id);
      }

      // Items updated: validate that at least one item exists
      if (!dto.items || dto.items.length === 0) {
        throw new HttpException(400, "At least one item is required for proforma invoice", ERROR_CODES.VALIDATION_ERROR);
      }

      let partyId = existingPI.partyId?._id || existingPI.partyId;
      if (dto.partyId) {
        const party = await this.partyRepository.getPartyById(dto.partyId);
        if (!party || !party.isActive) {
          throw new HttpException(404, ERROR_MESSAGES.PARTY_NOT_FOUND, ERROR_CODES.PARTY_NOT_FOUND);
        }
        partyId = generateObjectId(dto.partyId);
      }

      const calculatedItems: any[] = [];
      let subTotal = 0;
      let totalActualQuantity = 0;
      let totalBilledQuantity = 0;
      let primaryCompanyGodownId = dto.companyGodownId || (existingPI.companyGodownId?._id || existingPI.companyGodownId)?.toString();

      for (const itemInput of dto.items!) {
        let stockDoc: any = null;
        let sourceGodown: any = null;
        let ownerCompanyGodown: any = null;
        let rawItemId: any = null;
        let rawUom: any = null;
        let rawPer: any = null;
        let itemHsnCode = "";
        let dcNo = (itemInput.dcNo || "").trim();
        let lotNo = (itemInput.lotNo || "").trim();

        if (itemInput.godownStockId) {
          stockDoc = await this.godownStockRepository.findById(itemInput.godownStockId);
          if (!stockDoc || stockDoc.isDeleted) {
            throw new HttpException(404, "Godown stock batch not found", ERROR_CODES.NOT_FOUND);
          }

          sourceGodown = stockDoc.godownId;
          if (!sourceGodown || !sourceGodown.isActive) {
            throw new HttpException(400, "Source godown is inactive or not found", ERROR_CODES.GODOWN_INACTIVE);
          }

          ownerCompanyGodown = stockDoc.companyGodownId || sourceGodown;
          rawItemId = stockDoc.itemId?._id || stockDoc.itemId;
          rawUom = itemInput.uomId || stockDoc.uomId || stockDoc.itemId?.defaultUomId;
          rawPer = itemInput.perId || stockDoc.perId || stockDoc.itemId?.defaultPerId;
          dcNo = dcNo || stockDoc.dcNo || stockDoc.batchNo || "";
          lotNo = lotNo || stockDoc.lotNo || "";
        } else {
          if (!itemInput.itemId) {
            throw new HttpException(400, "Item ID is required for proforma invoice line", ERROR_CODES.VALIDATION_ERROR);
          }

          const targetGodownId = itemInput.godownId || primaryCompanyGodownId;
          if (targetGodownId) {
            sourceGodown = await this.godownRepository.findGodownById(targetGodownId);
            if (sourceGodown && !sourceGodown.isDeleted) {
              const targetCompanyGodownId = itemInput.companyGodownId || primaryCompanyGodownId || sourceGodown._id;
              ownerCompanyGodown = await this.godownRepository.findGodownById(targetCompanyGodownId);
            }
          }
          rawItemId = itemInput.itemId;
          rawUom = itemInput.uomId;
          rawPer = itemInput.perId;
        }

        if (ownerCompanyGodown) {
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
        }

        if (sourceGodown) {
          const hasSourceAccess = compareAdminAndGodownLocation(reqAdmin, sourceGodown);
          if (!hasSourceAccess) {
            throw new HttpException(403, ERROR_MESSAGES.GODOWN_ACCESS_DENIED, ERROR_CODES.GODOWN_ACCESS_DENIED);
          }
        }

        if (!primaryCompanyGodownId && ownerCompanyGodown) {
          primaryCompanyGodownId = (ownerCompanyGodown._id || ownerCompanyGodown).toString();
        }

        const actualQty = Number(Number(itemInput.actualQuantity ?? itemInput.quantity ?? 0).toFixed(3));
        if (actualQty <= 0) {
          throw new HttpException(400, "Actual quantity must be greater than zero", ERROR_CODES.VALIDATION_ERROR);
        }

        const billedQty = Number(Number(itemInput.billedQuantity ?? actualQty).toFixed(3));
        if (billedQty <= 0) {
          throw new HttpException(400, "Billed quantity must be greater than zero", ERROR_CODES.VALIDATION_ERROR);
        }

        const uomQty = itemInput.uomQuantity !== undefined && Number(itemInput.uomQuantity) > 0
          ? Number(Number(itemInput.uomQuantity).toFixed(3))
          : (stockDoc?.uomQuantity !== undefined && Number(stockDoc.uomQuantity) > 0 ? Number(Number(stockDoc.uomQuantity).toFixed(3)) : 1);

        const itemId = rawItemId.toString();
        const itemDoc = await this.itemRepository.getItemById(itemId);
        if (!itemDoc || !itemDoc.isActive) {
          throw new HttpException(404, ERROR_MESSAGES.ITEM_NOT_FOUND, ERROR_CODES.ITEM_NOT_FOUND);
        }

        if (!rawUom) {
          rawUom = itemDoc.defaultUomId;
        }
        if (!rawUom) {
          throw new HttpException(400, "UOM is required for proforma invoice item", ERROR_CODES.VALIDATION_ERROR);
        }
        const uomId = ((rawUom as any)._id || rawUom).toString();
        const uomDoc = await this.uomRepository.getUomById(uomId);
        if (!uomDoc || !uomDoc.isActive) {
          throw new HttpException(404, ERROR_MESSAGES.UOM_NOT_FOUND, ERROR_CODES.UOM_NOT_FOUND);
        }

        if (!rawPer) {
          rawPer = itemDoc.defaultPerId;
        }
        if (!rawPer) {
          throw new HttpException(400, "Per Unit is required for proforma invoice item", ERROR_CODES.VALIDATION_ERROR);
        }
        const perId = ((rawPer as any)._id || rawPer).toString();
        const perUnitDoc = await this.perUnitRepository.getPerUnitById(perId);
        if (!perUnitDoc || !perUnitDoc.isActive) {
          throw new HttpException(404, ERROR_MESSAGES.PER_UNIT_NOT_FOUND, ERROR_CODES.PER_UNIT_NOT_FOUND);
        }

        const multiplier = perUnitDoc?.multiplier && perUnitDoc.multiplier > 0 ? perUnitDoc.multiplier : 1;

        const rate = Number(itemInput.rate);
        if (rate < 0) {
          throw new HttpException(400, "Rate cannot be negative", ERROR_CODES.VALIDATION_ERROR);
        }

        itemHsnCode = (itemInput.hsnCode || itemDoc.hsnCode || (itemDoc.hsnCodeId as any)?.hsnCode || "").trim();

        const itemAmount = Number(((billedQty * rate) / multiplier).toFixed(2));

        subTotal = Number((subTotal + itemAmount).toFixed(2));
        totalActualQuantity = Number((totalActualQuantity + actualQty).toFixed(3));
        totalBilledQuantity = Number((totalBilledQuantity + billedQty).toFixed(3));

        calculatedItems.push({
          _id: generateObjectId(),
          godownStockId: stockDoc ? stockDoc._id : undefined,
          itemId: generateObjectId(itemId),
          godownId: sourceGodown ? generateObjectId(sourceGodown._id || sourceGodown) : undefined,
          companyGodownId: ownerCompanyGodown
            ? generateObjectId(ownerCompanyGodown._id || ownerCompanyGodown)
            : (primaryCompanyGodownId ? generateObjectId(primaryCompanyGodownId) : undefined),
          dcNo,
          lotNo,
          hsnCode: itemHsnCode,
          uomId: generateObjectId(uomId),
          uomQuantity: uomQty,
          actualQuantity: actualQty,
          billedQuantity: billedQty,
          quantity: actualQty,
          rate,
          perId: generateObjectId(perId),
          amount: itemAmount,
        });
      }

      subTotal = Number(subTotal.toFixed(2));

      const isGstBill = dto.isGstBill !== undefined ? Boolean(dto.isGstBill) : existingPI.isGstBill;
      let gstPercentage = 0;
      let gstAmount = 0;
      let totalAmount = subTotal;

      if (isGstBill) {
        gstPercentage =
          typeof dto.gstPercentage === "number" && dto.gstPercentage >= 0
            ? dto.gstPercentage
            : existingPI.gstPercentage || FINANCIAL_CONFIG.DEFAULT_GST_PERCENT;
        gstAmount = Number(((subTotal * gstPercentage) / 100).toFixed(2));
        totalAmount = Number((subTotal + gstAmount).toFixed(2));
      }

      const updateData: any = {
        salesTypeId,
        partyId,
        companyGodownId: primaryCompanyGodownId ? generateObjectId(primaryCompanyGodownId) : undefined,
        items: calculatedItems,
        subTotal,
        isGstBill,
        gstPercentage,
        gstAmount,
        totalAmount,
        totalActualQuantity,
        totalBilledQuantity,
        totalQuantity: totalActualQuantity,
        updatedBy: generateObjectId(reqAdmin.userId),
      };

      if (dto.date) {
        updateData.date = parseVoucherDate(dto.date);
      }
      if (dto.invoiceNo !== undefined) {
        updateData.invoiceNo = dto.invoiceNo.trim();
      }
      if (dto.dcNo !== undefined) {
        updateData.dcNo = dto.dcNo.trim();
      }
      if (dto.notes !== undefined) {
        updateData.notes = dto.notes.trim();
      }
      if (dto.narration !== undefined) {
        updateData.narration = dto.narration.trim();
      }

      // Note: This operation does NOT affect stock!
      await this.proformaInvoiceRepository.updateProformaInvoice(id, updateData);
      return await this.proformaInvoiceRepository.getProformaInvoiceById(id);
    } catch (error) {
      ErrorHandler.handleError(error, AdminErrorStage.ProformaInvoiceUseCase, this.logger);
    }
  }
}
