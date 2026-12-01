import { inject, injectable } from "tsyringe";
import { Logger } from "winston";
import { ProcessProgramRepository } from "@/infrastructure/repositories/admin/ProcessProgramRepository";
import { ItemRepository } from "@/infrastructure/repositories/admin/ItemRepository";
import { GodownRepository } from "@/infrastructure/repositories/admin/GodownRepository";
import { UpdateProcessProgramDTO, ProcessProgramType } from "@/shared/dto/admin/processProgramDTO";
import { ReqAdminDTO } from "@/shared/dto/admin/reqAdminDTO";
import { generateObjectId } from "@/shared/utils/generateObjectId";
import { getFinancialYearLabel, parseVoucherDate } from "@/shared/utils/formatUtils";
import { ErrorHandler } from "@/shared/utils/ErrorHandler";
import { AdminErrorStage } from "@/shared/constants/errorStage";
import HttpException from "@/shared/exceptions/HttpException";
import { ERROR_CODES, ERROR_MESSAGES } from "@/shared/constants/errorCodesMessages";
import { GodownType } from "@/domain/entities/admin/Godown";
import { validateStockModificationAccess } from "@/shared/utils/godownQueryHelper";

@injectable()
export class UpdateProcessProgramUseCase {
  constructor(
    @inject(ProcessProgramRepository) private processProgramRepository: ProcessProgramRepository,
    @inject(ItemRepository) private itemRepository: ItemRepository,
    @inject(GodownRepository) private godownRepository: GodownRepository,
    @inject("AdminLogger") private logger: Logger
  ) {}

  async execute(id: string, dto: UpdateProcessProgramDTO, reqAdmin: ReqAdminDTO) {
    try {
      const existing: any = await this.processProgramRepository.getProcessProgramById(id);
      if (!existing) {
        throw new HttpException(404, "Process program not found", ERROR_CODES.DELIVERY_CHALLAN_NOT_FOUND);
      }

      if (existing.stockTransferId) {
        throw new HttpException(
          400,
          "Process program generated from Stock Transfer cannot be edited here. Please update it in the Stock Transfer module.",
          ERROR_CODES.DELIVERY_CHALLAN_LINKED_TO_STOCK_TRANSFER
        );
      }

      // Check regional stock modification access on existing company godown
      if (existing.companyGodownId) {
        const existingGodown = await this.godownRepository.findGodownById(
          existing.companyGodownId._id || existing.companyGodownId
        );
        if (existingGodown) {
          const hasAccess = validateStockModificationAccess(reqAdmin, existingGodown);
          if (!hasAccess) {
            throw new HttpException(
              403,
              ERROR_MESSAGES.STOCK_MODIFICATION_DENIED,
              ERROR_CODES.GODOWN_ACCESS_DENIED
            );
          }
        }
      }

      const updateData: any = {
        updatedBy: generateObjectId(reqAdmin.userId),
      };

      if (dto.companyGodownId) {
        const newCompanyGodown = await this.godownRepository.findGodownById(dto.companyGodownId);
        if (!newCompanyGodown || newCompanyGodown.isDeleted) {
          throw new HttpException(404, ERROR_MESSAGES.GODOWN_NOT_FOUND, ERROR_CODES.GODOWN_NOT_FOUND);
        }
        if (!newCompanyGodown.isActive) {
          throw new HttpException(400, ERROR_MESSAGES.GODOWN_INACTIVE, ERROR_CODES.GODOWN_INACTIVE);
        }
        if (newCompanyGodown.type !== GodownType.COMPANY_GODOWN) {
          throw new HttpException(
            400,
            "Selected godown must be an active company godown",
            ERROR_CODES.COMPANY_GODOWN_INVALID
          );
        }
        const hasAccess = validateStockModificationAccess(reqAdmin, newCompanyGodown);
        if (!hasAccess) {
          throw new HttpException(
            403,
            ERROR_MESSAGES.STOCK_MODIFICATION_DENIED,
            ERROR_CODES.GODOWN_ACCESS_DENIED
          );
        }
        updateData.companyGodownId = generateObjectId(dto.companyGodownId);
      }

      if (dto.type !== undefined) updateData.type = dto.type;
      if (dto.programNumber !== undefined) {
        const trimmedNumber = dto.programNumber.trim();
        if (!trimmedNumber) {
          throw new HttpException(400, "Program / DC number cannot be empty", ERROR_CODES.VALIDATION_ERROR);
        }
        updateData.programNumber = trimmedNumber;
        updateData.dcNumber = trimmedNumber;
      } else if (dto.dcNumber !== undefined) {
        const trimmedNumber = dto.dcNumber.trim();
        if (!trimmedNumber) {
          throw new HttpException(400, "Program / DC number cannot be empty", ERROR_CODES.VALIDATION_ERROR);
        }
        updateData.programNumber = trimmedNumber;
        updateData.dcNumber = trimmedNumber;
      }
      if (dto.date !== undefined) updateData.date = parseVoucherDate(dto.date);

      const effectiveDate = updateData.date || new Date(existing.date);
      const effectiveProgramNumber = (updateData.programNumber || existing.programNumber || "").trim();
      const financialYear = getFinancialYearLabel(effectiveDate);
      updateData.financialYear = financialYear;

      if (dto.programNumber !== undefined || dto.dcNumber !== undefined || dto.date !== undefined) {
        const duplicate = await this.processProgramRepository.existsProgramNumberInFinancialYear(
          effectiveProgramNumber,
          effectiveDate,
          id
        );
        if (duplicate) {
          throw new HttpException(
            409,
            `Program / DC number '${effectiveProgramNumber}' already exists in financial year ${financialYear}`,
            ERROR_CODES.DC_NUMBER_ALREADY_EXISTS
          );
        }
      }
      if (dto.isGst !== undefined) updateData.isGst = Boolean(dto.isGst);
      if (dto.vehicleNo !== undefined) updateData.vehicleNo = dto.vehicleNo.trim();
      if (dto.narration !== undefined) updateData.narration = dto.narration.trim();

      if (dto.consignor) {
        let consignorName = dto.consignor.name?.trim() || "";
        let consignorAddress = dto.consignor.address?.trim() || "";
        let consignorState = dto.consignor.state?.trim() || "TAMILNADU";
        let consignorGstin = dto.consignor.gstin?.trim() || "";
        let consignorPhone = dto.consignor.phone?.trim() || "";

        if (dto.consignor.godownId) {
          const sourceGodown = await this.godownRepository.findGodownById(dto.consignor.godownId);
          if (sourceGodown && !sourceGodown.isDeleted) {
            if (!consignorName) consignorName = sourceGodown.name;
            if (!consignorAddress) consignorAddress = sourceGodown.address || "";
            if (!consignorGstin) consignorGstin = sourceGodown.gstin || "";
            if (!consignorPhone) consignorPhone = sourceGodown.phoneNumber || "";
            if (consignorState === "TAMILNADU" && sourceGodown.state) consignorState = sourceGodown.state;
          }
        }

        updateData.consignor = {
          godownId: dto.consignor.godownId ? generateObjectId(dto.consignor.godownId) : undefined,
          partyId: dto.consignor.partyId ? generateObjectId(dto.consignor.partyId) : undefined,
          name: consignorName || "Consignor",
          address: consignorAddress,
          state: consignorState,
          gstin: consignorGstin,
          phone: consignorPhone,
        };
      }

      if (dto.consignee) {
        let consigneeName = dto.consignee.name?.trim() || "";
        let consigneeAddress = dto.consignee.address?.trim() || "";
        let consigneeState = dto.consignee.state?.trim() || "TAMILNADU";
        let consigneeGstin = dto.consignee.gstin?.trim() || "";
        let consigneePhone = dto.consignee.phone?.trim() || "";

        if (dto.consignee.godownId) {
          const destGodown = await this.godownRepository.findGodownById(dto.consignee.godownId);
          if (destGodown && !destGodown.isDeleted) {
            if (!consigneeName) consigneeName = destGodown.name;
            if (!consigneeAddress) consigneeAddress = destGodown.address || "";
            if (!consigneeGstin) consigneeGstin = destGodown.gstin || "";
            if (!consigneePhone) consigneePhone = destGodown.phoneNumber || "";
            if (consigneeState === "TAMILNADU" && destGodown.state) consigneeState = destGodown.state;
          }
        }

        updateData.consignee = {
          godownId: dto.consignee.godownId ? generateObjectId(dto.consignee.godownId) : undefined,
          partyId: dto.consignee.partyId ? generateObjectId(dto.consignee.partyId) : undefined,
          name: consigneeName || "Consignee",
          address: consigneeAddress,
          state: consigneeState,
          gstin: consigneeGstin,
          phone: consigneePhone,
        };
      }

      if (dto.knittingDetails !== undefined) {
        let knitterName = dto.knittingDetails.knitterName?.trim() || "";
        let unitAddress = dto.knittingDetails.address?.trim() || "";
        let unitPhone = dto.knittingDetails.phone?.trim() || "";
        let unitGstin = dto.knittingDetails.gstin?.trim() || "";

        if (dto.knittingDetails.godownId) {
          const kGodown = await this.godownRepository.findGodownById(dto.knittingDetails.godownId);
          if (kGodown && !kGodown.isDeleted) {
            if (!knitterName) knitterName = kGodown.name;
            if (!unitAddress) unitAddress = kGodown.address || "";
            if (!unitPhone) unitPhone = kGodown.phoneNumber || "";
            if (!unitGstin) unitGstin = kGodown.gstin || "";
          }
        }

        const effectiveType = dto.type || existing.type;
        const defaultUnitName =
          effectiveType === ProcessProgramType.DYEING_PROGRAM
            ? "Dyeing Unit"
            : "Knitting Unit";

        updateData.knittingDetails = {
          godownId: dto.knittingDetails.godownId ? generateObjectId(dto.knittingDetails.godownId) : undefined,
          partyId: dto.knittingDetails.partyId ? generateObjectId(dto.knittingDetails.partyId) : undefined,
          knitterName: knitterName || defaultUnitName,
          address: unitAddress,
          phone: unitPhone,
          gstin: unitGstin,
          orderNo: dto.knittingDetails.orderNo?.trim() || "",
          fabricType: dto.knittingDetails.fabricType?.trim() || "",
          color: dto.knittingDetails.color?.trim() || "",
        };
      }

      if (dto.knittingSettings !== undefined) {
        updateData.knittingSettings = dto.knittingSettings.map((s) => ({
          description: s.description?.trim() || "",
          dia: s.dia?.trim() || "",
          gauge: s.gauge?.trim() || "",
          loopLength: s.loopLength?.trim() || "",
          value: s.value?.trim() || "",
          remarks: s.remarks?.trim() || "",
        }));
      }

      if (dto.items !== undefined) {
        const targetType = dto.type || existing.type;
        const isProcess =
          targetType === ProcessProgramType.KNITTING_PROGRAM ||
          targetType === ProcessProgramType.DYEING_PROGRAM;
        if (!isProcess && dto.items.length === 0) {
          throw new HttpException(400, "At least one item is required for Delivery Challan", ERROR_CODES.VALIDATION_ERROR);
        }
        let totalQuantity = 0;
        let totalUomQuantity = 0;
        const preparedItems = [];

        for (const it of dto.items) {
          const qty = Number(Number(it.quantity || 0).toFixed(3));
          if (qty <= 0) {
            throw new HttpException(400, "Item quantity must be greater than zero", ERROR_CODES.VALIDATION_ERROR);
          }
          totalQuantity = Number((totalQuantity + qty).toFixed(3));

          const uomQty = Number(Number(it.uomQuantity || 0).toFixed(3));
          if (uomQty > 0) totalUomQuantity = Number((totalUomQuantity + uomQty).toFixed(3));

          let itemName = (it.itemName || "").trim();
          let hsnCode = (it.hsnCode || "").trim();

          if (it.itemId) {
            const itemDoc: any = await this.itemRepository.getItemById(it.itemId);
            if (itemDoc) {
              if (!itemName) itemName = itemDoc.name;
              if (!hsnCode) hsnCode = itemDoc.hsnCode || "";
            }
          }

          const rate = Number(Number(it.rate || 0).toFixed(2));
          const amount = Number(Number(it.amount !== undefined ? it.amount : qty * rate).toFixed(2));

          preparedItems.push({
            itemId: it.itemId ? generateObjectId(it.itemId) : undefined,
            itemName: itemName || "Item",
            hsnCode,
            uomId: it.uomId ? generateObjectId(it.uomId) : undefined,
            uomSymbol: it.uomSymbol?.trim() || "",
            uomQuantity: uomQty,
            quantity: qty,
            rate,
            perId: it.perId ? generateObjectId(it.perId) : undefined,
            perSymbol: it.perSymbol?.trim() || "",
            amount,
          });
        }

        updateData.items = preparedItems;
        updateData.totalQuantity = totalQuantity;
        updateData.totalUomQuantity = totalUomQuantity;
      }

      await this.processProgramRepository.updateProcessProgram(id, updateData);
      return await this.processProgramRepository.getProcessProgramById(id);
    } catch (error) {
      ErrorHandler.handleError(error, AdminErrorStage.ProcessProgramUseCase, this.logger);
    }
  }
}
