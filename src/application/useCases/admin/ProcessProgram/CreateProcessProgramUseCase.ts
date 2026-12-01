import { inject, injectable } from "tsyringe";
import { Logger } from "winston";
import { ProcessProgramRepository } from "@/infrastructure/repositories/admin/ProcessProgramRepository";
import { GodownRepository } from "@/infrastructure/repositories/admin/GodownRepository";
import { ItemRepository } from "@/infrastructure/repositories/admin/ItemRepository";
import { CounterRepository } from "@/infrastructure/repositories/common/CounterRepository";
import {
  CreateProcessProgramDTO,
  ProcessProgramType,
} from "@/shared/dto/admin/processProgramDTO";
import { ReqAdminDTO } from "@/shared/dto/admin/reqAdminDTO";
import { generateObjectId } from "@/shared/utils/generateObjectId";
import { compareAdminAndGodownLocation, validateStockModificationAccess } from "@/shared/utils/godownQueryHelper";
import { getFinancialYearLabel, parseVoucherDate } from "@/shared/utils/formatUtils";
import { ErrorHandler } from "@/shared/utils/ErrorHandler";
import { AdminErrorStage } from "@/shared/constants/errorStage";
import HttpException from "@/shared/exceptions/HttpException";
import { ERROR_CODES, ERROR_MESSAGES } from "@/shared/constants/errorCodesMessages";
import { GodownType } from "@/domain/entities/admin/Godown";
import { StockTransferModel } from "@/domain/entities/admin/StockTransfer";

@injectable()
export class CreateProcessProgramUseCase {
  constructor(
    @inject(ProcessProgramRepository) private processProgramRepository: ProcessProgramRepository,
    @inject(GodownRepository) private godownRepository: GodownRepository,
    @inject(ItemRepository) private itemRepository: ItemRepository,
    @inject(CounterRepository) private counterRepository: CounterRepository,
    @inject("AdminLogger") private logger: Logger
  ) {}

  async execute(dto: CreateProcessProgramDTO, reqAdmin: ReqAdminDTO) {
    try {
      const programType = dto.type || ProcessProgramType.DELIVERY_CHALLAN;

      // 1. Mandatory Company Godown verification & stock modification permission
      let companyGodownIdInput = dto.companyGodownId;
      if (!companyGodownIdInput && dto.stockTransferId) {
        const st: any = await StockTransferModel.findById(dto.stockTransferId);
        if (st) {
          companyGodownIdInput =
            st.sourceItems?.[0]?.companyGodownId?.toString() ||
            st.companyGodownId?.toString() ||
            st.sourceItems?.[0]?.sourceGodownId?.toString();
        }
      }

      if (!companyGodownIdInput) {
        throw new HttpException(
          400,
          "Company godown is mandatory",
          ERROR_CODES.COMPANY_GODOWN_REQUIRED
        );
      }

      const companyGodown = await this.godownRepository.findGodownById(companyGodownIdInput);
      if (!companyGodown || companyGodown.isDeleted) {
        throw new HttpException(404, ERROR_MESSAGES.GODOWN_NOT_FOUND, ERROR_CODES.GODOWN_NOT_FOUND);
      }
      if (!companyGodown.isActive) {
        throw new HttpException(400, ERROR_MESSAGES.GODOWN_INACTIVE, ERROR_CODES.GODOWN_INACTIVE);
      }
      if (companyGodown.type !== GodownType.COMPANY_GODOWN) {
        throw new HttpException(
          400,
          "Selected godown must be an active company godown",
          ERROR_CODES.COMPANY_GODOWN_INVALID
        );
      }

      const hasCompanyGodownAccess = validateStockModificationAccess(reqAdmin, companyGodown);
      if (!hasCompanyGodownAccess) {
        throw new HttpException(
          403,
          ERROR_MESSAGES.STOCK_MODIFICATION_DENIED,
          ERROR_CODES.GODOWN_ACCESS_DENIED
        );
      }

      // Auto-populate consignor details from godown if godownId is provided
      let consignorName = dto.consignor?.name?.trim() || "";
      let consignorAddress = dto.consignor?.address?.trim() || "";
      let consignorState = dto.consignor?.state?.trim() || "TAMILNADU";
      let consignorGstin = dto.consignor?.gstin?.trim() || "";
      let consignorPhone = dto.consignor?.phone?.trim() || "";

      if (dto.consignor?.godownId) {
        const sourceGodown = await this.godownRepository.findGodownById(dto.consignor.godownId);
        if (sourceGodown && !sourceGodown.isDeleted) {
          const hasAccess = compareAdminAndGodownLocation(reqAdmin, sourceGodown);
          if (!hasAccess) {
            throw new HttpException(403, ERROR_MESSAGES.GODOWN_ACCESS_DENIED, ERROR_CODES.GODOWN_ACCESS_DENIED);
          }
          if (!consignorName) consignorName = sourceGodown.name;
          if (!consignorAddress) consignorAddress = sourceGodown.address || "";
          if (!consignorGstin) consignorGstin = sourceGodown.gstin || "";
          if (!consignorPhone) consignorPhone = sourceGodown.phoneNumber || "";
          if (consignorState === "TAMILNADU" && sourceGodown.state) consignorState = sourceGodown.state;
        }
      }

      // Auto-populate consignee details from godown if godownId is provided
      let consigneeName = dto.consignee?.name?.trim() || "";
      let consigneeAddress = dto.consignee?.address?.trim() || "";
      let consigneeState = dto.consignee?.state?.trim() || "TAMILNADU";
      let consigneeGstin = dto.consignee?.gstin?.trim() || "";
      let consigneePhone = dto.consignee?.phone?.trim() || "";

      if (dto.consignee?.godownId) {
        const destGodown = await this.godownRepository.findGodownById(dto.consignee.godownId);
        if (destGodown && !destGodown.isDeleted) {
          if (!consigneeName) consigneeName = destGodown.name;
          if (!consigneeAddress) consigneeAddress = destGodown.address || "";
          if (!consigneeGstin) consigneeGstin = destGodown.gstin || "";
          if (!consigneePhone) consigneePhone = destGodown.phoneNumber || "";
          if (consigneeState === "TAMILNADU" && destGodown.state) consigneeState = destGodown.state;
        }
      }

      // Process / Knitting / Dyeing Details setup
      const isProcessProgram =
        programType === ProcessProgramType.KNITTING_PROGRAM ||
        programType === ProcessProgramType.DYEING_PROGRAM;

      let knittingDetailsObj: any = undefined;
      if (dto.knittingDetails || isProcessProgram) {
        let knitterName = dto.knittingDetails?.knitterName?.trim() || "";
        let unitAddress = dto.knittingDetails?.address?.trim() || "";
        let unitPhone = dto.knittingDetails?.phone?.trim() || "";
        let unitGstin = dto.knittingDetails?.gstin?.trim() || "";

        if (dto.knittingDetails?.godownId) {
          const kGodown = await this.godownRepository.findGodownById(dto.knittingDetails.godownId);
          if (kGodown && !kGodown.isDeleted) {
            if (!knitterName) knitterName = kGodown.name;
            if (!unitAddress) unitAddress = kGodown.address || "";
            if (!unitPhone) unitPhone = kGodown.phoneNumber || "";
            if (!unitGstin) unitGstin = kGodown.gstin || "";
          }
        }

        const defaultUnitName =
          programType === ProcessProgramType.DYEING_PROGRAM
            ? "Dyeing Unit"
            : "Knitting Unit";

        knittingDetailsObj = {
          godownId: dto.knittingDetails?.godownId ? generateObjectId(dto.knittingDetails.godownId) : undefined,
          partyId: dto.knittingDetails?.partyId ? generateObjectId(dto.knittingDetails.partyId) : undefined,
          knitterName: knitterName || defaultUnitName,
          address: unitAddress,
          phone: unitPhone,
          gstin: unitGstin,
          orderNo: dto.knittingDetails?.orderNo?.trim() || "",
          fabricType: dto.knittingDetails?.fabricType?.trim() || "",
          color: dto.knittingDetails?.color?.trim() || "",
        };
      }

      const programDate = parseVoucherDate(dto.date);
      const financialYear = getFinancialYearLabel(programDate);

      // Sequential program / DC number (validated per April 1 - March 31 financial year cycle)
      let programNumber = (dto.programNumber || dto.dcNumber || "").trim();
      if (programNumber) {
        const duplicate = await this.processProgramRepository.existsProgramNumberInFinancialYear(
          programNumber,
          programDate
        );
        if (duplicate) {
          throw new HttpException(
            409,
            `Program / DC number '${programNumber}' already exists in financial year ${financialYear}`,
            ERROR_CODES.DC_NUMBER_ALREADY_EXISTS
          );
        }
      } else {
        let counterKey = "DELIVERY_CHALLAN_NUMBER";
        let prefix = "DC";
        if (programType === ProcessProgramType.KNITTING_PROGRAM) {
          counterKey = "KNITTING_PROGRAM_NUMBER";
          prefix = "KP";
        } else if (programType === ProcessProgramType.DYEING_PROGRAM) {
          counterKey = "DYEING_PROGRAM_NUMBER";
          prefix = "DP";
        }

        const maxAttempts = 50;
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          const seq = await this.counterRepository.getNextSequence(counterKey, this.logger);
          const candidate = `${prefix}_${seq.toString().padStart(4, "0")}`;
          const existsInFy = await this.processProgramRepository.existsProgramNumberInFinancialYear(
            candidate,
            programDate
          );
          if (!existsInFy) {
            programNumber = candidate;
            break;
          }
        }

        if (!programNumber) {
          throw new HttpException(
            409,
            `Unable to generate unique Program / DC number in financial year ${financialYear}`,
            ERROR_CODES.DC_NUMBER_ALREADY_EXISTS
          );
        }
      }

      let totalQuantity = 0;
      let totalUomQuantity = 0;

      const itemsList = dto.items || [];
      if (!isProcessProgram && itemsList.length === 0) {
        throw new HttpException(400, "At least one item is required for Delivery Challan", ERROR_CODES.VALIDATION_ERROR);
      }

      const preparedItems = [];
      for (const it of itemsList) {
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

      const preparedSettings = (dto.knittingSettings || []).map((s) => ({
        description: s.description?.trim() || "",
        dia: s.dia?.trim() || "",
        gauge: s.gauge?.trim() || "",
        loopLength: s.loopLength?.trim() || "",
        value: s.value?.trim() || "",
        remarks: s.remarks?.trim() || "",
      }));

      const programObjectId = generateObjectId();

      await this.processProgramRepository.createProcessProgram({
        _id: programObjectId,
        type: programType,
        companyGodownId: generateObjectId(companyGodownIdInput) as any,
        programNumber,
        dcNumber: programNumber,
        date: programDate,
        financialYear,
        isGst: Boolean(dto.isGst),
        stockTransferId: dto.stockTransferId ? generateObjectId(dto.stockTransferId) as any : undefined,
        consignor: {
          godownId: dto.consignor?.godownId ? generateObjectId(dto.consignor.godownId) : undefined,
          partyId: dto.consignor?.partyId ? generateObjectId(dto.consignor.partyId) : undefined,
          name: consignorName || (isProcessProgram ? "" : "Consignor"),
          address: consignorAddress,
          state: consignorState,
          gstin: consignorGstin,
          phone: consignorPhone,
        },
        consignee: {
          godownId: dto.consignee?.godownId ? generateObjectId(dto.consignee.godownId) : undefined,
          partyId: dto.consignee?.partyId ? generateObjectId(dto.consignee.partyId) : undefined,
          name: consigneeName || (isProcessProgram ? "" : "Consignee"),
          address: consigneeAddress,
          state: consigneeState,
          gstin: consigneeGstin,
          phone: consigneePhone,
        },
        knittingDetails: knittingDetailsObj,
        knittingSettings: preparedSettings as any,
        items: preparedItems as any,
        totalQuantity,
        totalUomQuantity,
        vehicleNo: dto.vehicleNo?.trim() || "",
        narration: dto.narration?.trim() || "",
        isActive: true,
        createdBy: generateObjectId(reqAdmin.userId) as any,
      });

      return await this.processProgramRepository.getProcessProgramById(programObjectId);
    } catch (error) {
      ErrorHandler.handleError(error, AdminErrorStage.ProcessProgramUseCase, this.logger);
    }
  }
}
