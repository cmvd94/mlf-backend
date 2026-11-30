import { inject, injectable } from "tsyringe";
import { Logger } from "winston";
import { ProcessProgramRepository } from "@/infrastructure/repositories/admin/ProcessProgramRepository";
import { ReqAdminDTO } from "@/shared/dto/admin/reqAdminDTO";
import { ErrorHandler } from "@/shared/utils/ErrorHandler";
import { AdminErrorStage } from "@/shared/constants/errorStage";
import HttpException from "@/shared/exceptions/HttpException";
import { ERROR_CODES, ERROR_MESSAGES } from "@/shared/constants/errorCodesMessages";

@injectable()
export class DeleteProcessProgramUseCase {
  constructor(
    @inject(ProcessProgramRepository) private processProgramRepository: ProcessProgramRepository,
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

      return await this.processProgramRepository.deleteProcessProgram(id, reqAdmin.userId);
    } catch (error) {
      ErrorHandler.handleError(error, AdminErrorStage.ProcessProgramUseCase, this.logger);
    }
  }
}
