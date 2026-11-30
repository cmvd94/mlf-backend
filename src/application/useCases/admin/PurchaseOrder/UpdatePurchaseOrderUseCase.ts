import { inject, injectable } from "tsyringe";
import { Logger } from "winston";
import { PurchaseOrderRepository } from "@/infrastructure/repositories/admin/PurchaseOrderRepository";
import { PartyRepository } from "@/infrastructure/repositories/admin/PartyRepository";
import { PurchaseTypeRepository } from "@/infrastructure/repositories/admin/PurchaseTypeRepository";
import { ItemRepository } from "@/infrastructure/repositories/admin/ItemRepository";
import { UomRepository } from "@/infrastructure/repositories/admin/UomRepository";
import { PerUnitRepository } from "@/infrastructure/repositories/admin/PerUnitRepository";
import { GodownRepository } from "@/infrastructure/repositories/admin/GodownRepository";
import { UpdatePurchaseOrderDTO } from "@/shared/dto/admin/purchaseOrderDTO";
import { ReqAdminDTO } from "@/shared/dto/admin/reqAdminDTO";
import { generateObjectId } from "@/shared/utils/generateObjectId";
import { compareAdminAndGodownLocation, validateStockModificationAccess, validateStockModificationAccessWithFetch } from "@/shared/utils/godownQueryHelper";
import { parseVoucherDate } from "@/shared/utils/formatUtils";
import { ErrorHandler } from "@/shared/utils/ErrorHandler";
import { AdminErrorStage } from "@/shared/constants/errorStage";
import { FINANCIAL_CONFIG } from "@/shared/constants/financialConfig";
import { GodownType } from "@/domain/entities/admin/Godown";
import HttpException from "@/shared/exceptions/HttpException";
import { ERROR_CODES, ERROR_MESSAGES } from "@/shared/constants/errorCodesMessages";

@injectable()
export class UpdatePurchaseOrderUseCase {
  constructor(
    @inject(PurchaseOrderRepository) private purchaseOrderRepository: PurchaseOrderRepository,
    @inject(PartyRepository) private partyRepository: PartyRepository,
    @inject(PurchaseTypeRepository) private purchaseTypeRepository: PurchaseTypeRepository,
    @inject(ItemRepository) private itemRepository: ItemRepository,
    @inject(UomRepository) private uomRepository: UomRepository,
    @inject(PerUnitRepository) private perUnitRepository: PerUnitRepository,
    @inject(GodownRepository) private godownRepository: GodownRepository,
    @inject("AdminLogger") private logger: Logger
  ) {}

  async execute(id: string, dto: UpdatePurchaseOrderDTO, reqAdmin: ReqAdminDTO) {
    try {
      // 1. Fetch existing purchase order
      const existingPO: any = await this.purchaseOrderRepository.getPurchaseOrderById(id);
      if (!existingPO) {
        throw new HttpException(404, ERROR_MESSAGES.PURCHASE_ORDER_NOT_FOUND, ERROR_CODES.PURCHASE_ORDER_NOT_FOUND);
      }

      // 2. Validate admin hierarchy access and stock modification access for existing PO's company godown
      const currentCompanyGodown = existingPO.companyGodownId || existingPO.godownId;
      if (currentCompanyGodown) {
        const hasCompanyAccess = await validateStockModificationAccessWithFetch(
          reqAdmin,
          currentCompanyGodown,
          this.godownRepository
        );
        if (!hasCompanyAccess) {
          throw new HttpException(
            403,
            ERROR_MESSAGES.STOCK_MODIFICATION_DENIED,
            ERROR_CODES.GODOWN_ACCESS_DENIED
          );
        }
      }

      if (existingPO.items && existingPO.items.length > 0) {
        for (const it of existingPO.items) {
          const itGodown = it.godownId;
          if (itGodown) {
            const hasAccess = compareAdminAndGodownLocation(reqAdmin, itGodown);
            if (!hasAccess) {
              throw new HttpException(
                403,
                ERROR_MESSAGES.GODOWN_ACCESS_DENIED,
                ERROR_CODES.GODOWN_ACCESS_DENIED
              );
            }
          }
        }
      } else if (existingPO.godownId) {
        const hasAccess = compareAdminAndGodownLocation(reqAdmin, existingPO.godownId);
        if (!hasAccess) {
          throw new HttpException(
            403,
            ERROR_MESSAGES.GODOWN_ACCESS_DENIED,
            ERROR_CODES.GODOWN_ACCESS_DENIED
          );
        }
      }

      const updateData: any = {
        updatedBy: generateObjectId(reqAdmin.userId),
      };

      // Verify company godown if updated
      if (dto.companyGodownId) {
        const newCompanyGodown = await this.godownRepository.findGodownById(dto.companyGodownId);
        if (!newCompanyGodown || newCompanyGodown.isDeleted) {
          throw new HttpException(404, ERROR_MESSAGES.GODOWN_NOT_FOUND, ERROR_CODES.GODOWN_NOT_FOUND);
        }
        if (!newCompanyGodown.isActive) {
          throw new HttpException(400, ERROR_MESSAGES.GODOWN_INACTIVE, ERROR_CODES.GODOWN_INACTIVE);
        }
        if (newCompanyGodown.type !== GodownType.COMPANY_GODOWN) {
          throw new HttpException(400, ERROR_MESSAGES.COMPANY_GODOWN_INVALID, ERROR_CODES.COMPANY_GODOWN_INVALID);
        }
        const hasNewCompanyAccess = validateStockModificationAccess(reqAdmin, newCompanyGodown);
        if (!hasNewCompanyAccess) {
          throw new HttpException(
            403,
            ERROR_MESSAGES.STOCK_MODIFICATION_DENIED,
            ERROR_CODES.GODOWN_ACCESS_DENIED
          );
        }
        updateData.companyGodownId = generateObjectId(dto.companyGodownId);
        updateData.godownId = generateObjectId(dto.companyGodownId);
      }

      // 3. Verify party if updated
      if (dto.partyId) {
        const party = await this.partyRepository.getPartyById(dto.partyId);
        if (!party || !party.isActive) {
          throw new HttpException(404, ERROR_MESSAGES.PARTY_NOT_FOUND, ERROR_CODES.PARTY_NOT_FOUND);
        }
        updateData.partyId = generateObjectId(dto.partyId);
      }

      // 4. Verify purchase type if updated
      if (dto.purchaseTypeId) {
        const purchaseType = await this.purchaseTypeRepository.getPurchaseTypeById(dto.purchaseTypeId);
        if (!purchaseType || !purchaseType.isActive) {
          throw new HttpException(404, ERROR_MESSAGES.PURCHASE_TYPE_NOT_FOUND, ERROR_CODES.PURCHASE_TYPE_NOT_FOUND);
        }
        updateData.purchaseTypeId = generateObjectId(dto.purchaseTypeId);
      }

      if (dto.date) {
        updateData.date = parseVoucherDate(dto.date);
      }

      if (dto.notes !== undefined) {
        updateData.notes = dto.notes.trim();
      }

      const effectiveCompanyGodownId = generateObjectId(
        updateData.companyGodownId ||
        (existingPO.companyGodownId?._id ||
          existingPO.companyGodownId ||
          existingPO.godownId?._id ||
          existingPO.godownId)
      );

      // 5. If items are being updated, validate lines and calculate amounts
      if (dto.items && Array.isArray(dto.items) && dto.items.length > 0) {
        const calculatedItems: any[] = [];
        let subTotal = 0;
        let totalActualQuantity = 0;
        let totalBilledQuantity = 0;

        for (let i = 0; i < dto.items.length; i++) {
          const itemDto = dto.items[i];
          const targetGodownId = itemDto.godownId || effectiveCompanyGodownId.toString();
          if (!targetGodownId) {
            throw new HttpException(400, "Godown ID is required for each item", ERROR_CODES.VALIDATION_ERROR);
          }

          const godown = await this.godownRepository.findGodownById(targetGodownId);
          if (!godown || godown.isDeleted) {
            throw new HttpException(404, ERROR_MESSAGES.GODOWN_NOT_FOUND, ERROR_CODES.GODOWN_NOT_FOUND);
          }
          if (!godown.isActive) {
            throw new HttpException(400, ERROR_MESSAGES.GODOWN_INACTIVE, ERROR_CODES.GODOWN_INACTIVE);
          }

          const hasAccess = compareAdminAndGodownLocation(reqAdmin, godown);
          if (!hasAccess) {
            throw new HttpException(
              403,
              ERROR_MESSAGES.GODOWN_ACCESS_DENIED,
              ERROR_CODES.GODOWN_ACCESS_DENIED
            );
          }

          const item = await this.itemRepository.getItemById(itemDto.itemId);
          if (!item || !item.isActive) {
            throw new HttpException(404, ERROR_MESSAGES.ITEM_NOT_FOUND, ERROR_CODES.ITEM_NOT_FOUND);
          }

          const uom = await this.uomRepository.getUomById(itemDto.uomId);
          if (!uom || !uom.isActive) {
            throw new HttpException(404, ERROR_MESSAGES.UOM_NOT_FOUND, ERROR_CODES.UOM_NOT_FOUND);
          }

          const perUnit = await this.perUnitRepository.getPerUnitById(itemDto.perId);
          if (!perUnit || !perUnit.isActive) {
            throw new HttpException(404, ERROR_MESSAGES.PER_UNIT_NOT_FOUND, ERROR_CODES.PER_UNIT_NOT_FOUND);
          }

          const multiplier = perUnit.multiplier && perUnit.multiplier > 0 ? perUnit.multiplier : 1;
          const actualQty = Number(Number(itemDto.actualQuantity).toFixed(3));
          const billedQty = Number(Number(itemDto.billedQuantity).toFixed(3));
          const rate = Number(Number(itemDto.rate).toFixed(2));
          const itemAmount = Number(((billedQty * rate) / multiplier).toFixed(2));
          const uomQty = Number(Number(itemDto.uomQuantity || actualQty || 1).toFixed(3));

          subTotal = Number((subTotal + itemAmount).toFixed(2));
          totalActualQuantity = Number((totalActualQuantity + actualQty).toFixed(3));
          totalBilledQuantity = Number((totalBilledQuantity + billedQty).toFixed(3));

          const itemSubdocId = itemDto._id
            ? generateObjectId(itemDto._id)
            : (existingPO.items?.[i]?._id
              ? generateObjectId(existingPO.items[i]._id)
              : generateObjectId());

          calculatedItems.push({
            _id: itemSubdocId,
            itemId: generateObjectId(itemDto.itemId) as any,
            godownId: generateObjectId(targetGodownId) as any,
            companyGodownId: effectiveCompanyGodownId,
            dcNo: (itemDto.dcNo || itemDto.batchNo || "").trim(),
            lotNo: itemDto.lotNo?.trim() || "",
            uomId: generateObjectId(itemDto.uomId) as any,
            uomQuantity: uomQty,
            actualQuantity: actualQty,
            billedQuantity: billedQty,
            rate: Number(itemDto.rate),
            perId: generateObjectId(itemDto.perId) as any,
            amount: itemAmount,
          });
        }

        subTotal = Number(subTotal.toFixed(2));

        // GST Calculation
        const isGstBill =
          dto.isGstBill !== undefined
            ? Boolean(dto.isGstBill)
            : Boolean(existingPO.isGstBill);

        let gstPercentage = 0;
        let gstAmount = 0;
        let totalAmount = subTotal;

        if (isGstBill) {
          gstPercentage =
            typeof dto.gstPercentage === "number" && dto.gstPercentage >= 0
              ? dto.gstPercentage
              : typeof existingPO.gstPercentage === "number" && existingPO.gstPercentage > 0
              ? existingPO.gstPercentage
              : FINANCIAL_CONFIG.DEFAULT_GST_PERCENT;
          gstAmount = Number(((subTotal * gstPercentage) / 100).toFixed(2));
          totalAmount = Number((subTotal + gstAmount).toFixed(2));
        }

        updateData.items = calculatedItems;
        updateData.subTotal = subTotal;
        updateData.isGstBill = isGstBill;
        updateData.gstPercentage = gstPercentage;
        updateData.gstAmount = gstAmount;
        updateData.totalAmount = totalAmount;
        updateData.totalActualQuantity = totalActualQuantity;
        updateData.totalBilledQuantity = totalBilledQuantity;

        // Update legacy mirror fields
        updateData.itemId = calculatedItems[0].itemId;
        updateData.dcNo = calculatedItems[0].dcNo;
        updateData.lotNo = calculatedItems[0].lotNo;
        updateData.uomId = calculatedItems[0].uomId;
        updateData.uomQuantity = calculatedItems[0].uomQuantity;
        updateData.actualQuantity = calculatedItems[0].actualQuantity;
        updateData.billedQuantity = calculatedItems[0].billedQuantity;
        updateData.rate = calculatedItems[0].rate;
        updateData.perId = calculatedItems[0].perId;
        updateData.amount = totalAmount;
      } else if (dto.isGstBill !== undefined || dto.gstPercentage !== undefined) {
        const isGstBill = dto.isGstBill !== undefined ? Boolean(dto.isGstBill) : Boolean(existingPO.isGstBill);
        let gstPercentage = 0;
        let gstAmount = 0;
        let totalAmount = existingPO.subTotal;

        if (isGstBill) {
          gstPercentage =
            typeof dto.gstPercentage === "number" && dto.gstPercentage >= 0
              ? dto.gstPercentage
              : typeof existingPO.gstPercentage === "number" && existingPO.gstPercentage > 0
              ? existingPO.gstPercentage
              : FINANCIAL_CONFIG.DEFAULT_GST_PERCENT;
          gstAmount = Number(((existingPO.subTotal * gstPercentage) / 100).toFixed(2));
          totalAmount = Number((existingPO.subTotal + gstAmount).toFixed(2));
        }

        updateData.isGstBill = isGstBill;
        updateData.gstPercentage = gstPercentage;
        updateData.gstAmount = gstAmount;
        updateData.totalAmount = totalAmount;
      }

      // Note: This operation does NOT affect stock!
      await this.purchaseOrderRepository.updatePurchaseOrder(id, updateData);
      const po: any = await this.purchaseOrderRepository.getPurchaseOrderById(id);
      if (po) po.poNumber = po.purchaseOrderNumber;
      return po;
    } catch (error) {
      ErrorHandler.handleError(error, AdminErrorStage.PurchaseOrderUseCase, this.logger);
    }
  }
}
