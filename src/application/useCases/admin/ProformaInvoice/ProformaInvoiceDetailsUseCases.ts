import { inject, injectable } from "tsyringe";
import { Logger } from "winston";
import { ProformaInvoiceRepository } from "@/infrastructure/repositories/admin/ProformaInvoiceRepository";
import { GodownRepository } from "@/infrastructure/repositories/admin/GodownRepository";
import { ReqAdminDTO } from "@/shared/dto/admin/reqAdminDTO";
import { compareAdminAndGodownLocation, validateStockModificationAccessWithFetch } from "@/shared/utils/godownQueryHelper";
import { ErrorHandler } from "@/shared/utils/ErrorHandler";
import { AdminErrorStage } from "@/shared/constants/errorStage";
import HttpException from "@/shared/exceptions/HttpException";
import { ERROR_CODES, ERROR_MESSAGES } from "@/shared/constants/errorCodesMessages";

@injectable()
export class GetProformaInvoiceByIdUseCase {
  constructor(
    @inject(ProformaInvoiceRepository) private proformaInvoiceRepository: ProformaInvoiceRepository,
    @inject(GodownRepository) private godownRepository: GodownRepository,
    @inject("AdminLogger") private logger: Logger
  ) {}

  async execute(id: string, reqAdmin: ReqAdminDTO) {
    try {
      const pi: any = await this.proformaInvoiceRepository.getProformaInvoiceById(id);
      if (!pi) {
        throw new HttpException(404, ERROR_MESSAGES.PROFORMA_INVOICE_NOT_FOUND, ERROR_CODES.PROFORMA_INVOICE_NOT_FOUND);
      }

      if (pi.companyGodownId) {
        const hasCompanyAccess = await validateStockModificationAccessWithFetch(
          reqAdmin,
          pi.companyGodownId,
          this.godownRepository
        );
        if (!hasCompanyAccess) {
          throw new HttpException(
            403,
            ERROR_MESSAGES.GODOWN_ACCESS_DENIED,
            ERROR_CODES.GODOWN_ACCESS_DENIED
          );
        }
      }

      for (const it of pi.items || []) {
        if (it.godownId) {
          const hasItemAccess = compareAdminAndGodownLocation(reqAdmin, it.godownId as any);
          if (!hasItemAccess) {
            throw new HttpException(
              403,
              ERROR_MESSAGES.GODOWN_ACCESS_DENIED,
              ERROR_CODES.GODOWN_ACCESS_DENIED
            );
          }
        }
      }

      return pi;
    } catch (error) {
      ErrorHandler.handleError(error, AdminErrorStage.ProformaInvoiceUseCase, this.logger);
    }
  }
}

@injectable()
export class DeleteProformaInvoiceUseCase {
  constructor(
    @inject(ProformaInvoiceRepository) private proformaInvoiceRepository: ProformaInvoiceRepository,
    @inject(GodownRepository) private godownRepository: GodownRepository,
    @inject("AdminLogger") private logger: Logger
  ) {}

  async execute(id: string, reqAdmin: ReqAdminDTO) {
    try {
      const pi: any = await this.proformaInvoiceRepository.getProformaInvoiceById(id);
      if (!pi || pi.isDeleted) {
        throw new HttpException(404, ERROR_MESSAGES.PROFORMA_INVOICE_NOT_FOUND, ERROR_CODES.PROFORMA_INVOICE_NOT_FOUND);
      }

      if (pi.companyGodownId) {
        const canModify = await validateStockModificationAccessWithFetch(
          reqAdmin,
          pi.companyGodownId,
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

      for (const it of pi.items || []) {
        if (it.godownId) {
          const hasAccess = compareAdminAndGodownLocation(reqAdmin, it.godownId as any);
          if (!hasAccess) {
            throw new HttpException(
              403,
              ERROR_MESSAGES.GODOWN_ACCESS_DENIED,
              ERROR_CODES.GODOWN_ACCESS_DENIED
            );
          }
        }
      }

      // Note: This operation does NOT affect stock!
      await this.proformaInvoiceRepository.deleteProformaInvoice(id, reqAdmin.userId);

      return {
        _id: pi._id,
        proformaInvoiceNumber: pi.proformaInvoiceNumber,
        isDeleted: true,
      };
    } catch (error) {
      ErrorHandler.handleError(error, AdminErrorStage.ProformaInvoiceUseCase, this.logger);
    }
  }
}
