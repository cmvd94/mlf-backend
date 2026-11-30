import { inject, injectable } from "tsyringe";
import { Logger } from "winston";
import { ProcessProgramRepository } from "@/infrastructure/repositories/admin/ProcessProgramRepository";
import { GodownRepository } from "@/infrastructure/repositories/admin/GodownRepository";
import { GetProcessProgramListQueryDTO } from "@/shared/dto/admin/processProgramDTO";
import { ReqAdminDTO } from "@/shared/dto/admin/reqAdminDTO";
import { SuperAdmin } from "@/shared/constants/adminRole";
import { generateGodownQuery, compareAdminAndGodownLocation } from "@/shared/utils/godownQueryHelper";
import { generateObjectId } from "@/shared/utils/generateObjectId";
import { ErrorHandler } from "@/shared/utils/ErrorHandler";
import { AdminErrorStage } from "@/shared/constants/errorStage";
import HttpException from "@/shared/exceptions/HttpException";
import { ERROR_CODES, ERROR_MESSAGES } from "@/shared/constants/errorCodesMessages";

@injectable()
export class GetProcessProgramListUseCase {
  constructor(
    @inject(ProcessProgramRepository) private processProgramRepository: ProcessProgramRepository,
    @inject(GodownRepository) private godownRepository: GodownRepository,
    @inject("AdminLogger") private logger: Logger
  ) {}

  async execute(dto: GetProcessProgramListQueryDTO, reqAdmin: ReqAdminDTO) {
    try {
      // 1. Regional access scope check
      const { query: godownQuery, hasAccess } = generateGodownQuery({}, reqAdmin);
      if (!hasAccess) {
        throw new HttpException(403, ERROR_MESSAGES.GODOWN_ACCESS_DENIED, ERROR_CODES.GODOWN_ACCESS_DENIED);
      }

      const accessibleGodowns = await this.godownRepository.getAllGodownsByQuery(godownQuery);
      const accessibleGodownIds = accessibleGodowns.map((g) => g._id.toString());

      const filterQuery: any = {
        isDeleted: false,
      };

      // Type filter (for dynamic enum tabs: DELIVERY_CHALLAN, KNITTING_CHARGE)
      if (dto.type && dto.type.trim().length > 0) {
        filterQuery.type = dto.type.trim();
      }

      // GST vs Non-GST filter
      if (dto.isGst !== undefined && dto.isGst !== null) {
        filterQuery.isGst = Boolean(dto.isGst);
      }

      // Godown filter
      if (dto.godownId && dto.godownId.trim().length > 0) {
        const targetGodown = await this.godownRepository.findGodownById(dto.godownId.trim());
        if (!targetGodown || targetGodown.isDeleted) {
          throw new HttpException(404, ERROR_MESSAGES.GODOWN_NOT_FOUND, ERROR_CODES.GODOWN_NOT_FOUND);
        }
        const canAccess = compareAdminAndGodownLocation(reqAdmin, targetGodown);
        if (!canAccess) {
          throw new HttpException(403, ERROR_MESSAGES.GODOWN_ACCESS_DENIED, ERROR_CODES.GODOWN_ACCESS_DENIED);
        }

        const godownObjectId = generateObjectId(dto.godownId.trim());
        filterQuery.$or = [
          { "consignor.godownId": godownObjectId },
          { "consignee.godownId": godownObjectId },
        ];
      } else if (reqAdmin.role !== SuperAdmin.SUPER_ADMIN && accessibleGodownIds.length > 0) {
        const accessibleObjectIds = accessibleGodownIds.map((id) => generateObjectId(id));
        filterQuery.$or = [
          { "consignor.godownId": { $in: accessibleObjectIds } },
          { "consignee.godownId": { $in: accessibleObjectIds } },
          // Allow manual DC/Program created by same user if not linked to a godown
          { createdBy: generateObjectId(reqAdmin.userId) },
        ];
      }

      // Date range filter
      if (dto.fromDate || dto.toDate) {
        filterQuery.date = {};
        if (dto.fromDate) {
          const from = new Date(dto.fromDate);
          from.setHours(0, 0, 0, 0);
          filterQuery.date.$gte = from;
        }
        if (dto.toDate) {
          const to = new Date(dto.toDate);
          to.setHours(23, 59, 59, 999);
          filterQuery.date.$lte = to;
        }
      }

      // Search filter
      if (dto.search && dto.search.trim().length > 0) {
        const regex = new RegExp(dto.search.trim(), "i");
        filterQuery.$and = filterQuery.$and || [];
        filterQuery.$and.push({
          $or: [
            { programNumber: regex },
            { dcNumber: regex },
            { vehicleNo: regex },
            { narration: regex },
            { "consignor.name": regex },
            { "consignee.name": regex },
            { "knittingDetails.knitterName": regex },
            { "knittingDetails.orderNo": regex },
            { "knittingDetails.fabricType": regex },
            { "knittingDetails.color": regex },
            { "items.itemName": regex },
          ],
        });
      }

      const page = Number(dto.page) || 1;
      const limit = Number(dto.limit) || 20;

      return await this.processProgramRepository.getProcessProgramList(filterQuery, page, limit);
    } catch (error) {
      ErrorHandler.handleError(error, AdminErrorStage.ProcessProgramUseCase, this.logger);
    }
  }
}
