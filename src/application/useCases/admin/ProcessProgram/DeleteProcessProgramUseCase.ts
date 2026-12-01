import { inject, injectable } from "tsyringe";
import { Logger } from "winston";
import { ProcessProgramRepository } from "@/infrastructure/repositories/admin/ProcessProgramRepository";
import { GodownRepository } from "@/infrastructure/repositories/admin/GodownRepository";
import { ReqAdminDTO } from "@/shared/dto/admin/reqAdminDTO";
import { ErrorHandler } from "@/shared/utils/ErrorHandler";
import { AdminErrorStage } from "@/shared/constants/errorStage";
import HttpException from "@/shared/exceptions/HttpException";
import { ERROR_CODES, ERROR_MESSAGES } from "@/shared/constants/errorCodesMessages";
import { validateStockModificationAccess } from "@/shared/utils/godownQueryHelper";

@injectable()
export class DeleteProcessProgramUseCase {
  constructor(
    @inject(ProcessProgramRepository) private processProgramRepository: ProcessProgramRepository,
    @inject(GodownRepository) private godownRepository: GodownRepository,
    @inject("AdminLogger") private logger: Logger
  ) {}

  async execute(id: string, reqAdmin: ReqAdminDTO) {
    try {
      const existing: any = await this.processProgramRepository.getProcessProgramById(id);
      if (!existing) {
        throw new HttpException(404, "Process program not found", ERROR_CODES.DELIVERY_CHALLAN_NOT_FOUND);
      }

      if (existing.stockTransferId) {
        throw new HttpException(
          400,
          "Process program generated from Stock Transfer cannot be deleted here. Please delete or manage it in the Stock Transfer module.",
          ERROR_CODES.DELIVERY_CHALLAN_LINKED_TO_STOCK_TRANSFER
        );
      }

      // Check regional stock modification access on existing company godown
      if (existing.companyGodownId) {
        const companyGodown = await this.godownRepository.findGodownById(
          existing.companyGodownId._id || existing.companyGodownId
        );
        if (companyGodown) {
          const hasAccess = validateStockModificationAccess(reqAdmin, companyGodown);
          if (!hasAccess) {
            throw new HttpException(
              403,
              ERROR_MESSAGES.STOCK_MODIFICATION_DENIED,
              ERROR_CODES.GODOWN_ACCESS_DENIED
            );
          }
        }
      }

      return await this.processProgramRepository.deleteProcessProgram(id, reqAdmin.userId);
    } catch (error) {
      ErrorHandler.handleError(error, AdminErrorStage.ProcessProgramUseCase, this.logger);
    }
  }
}
