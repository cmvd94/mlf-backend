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
import { parseVoucherDate } from "@/shared/utils/formatUtils";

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
        return {
          challans: [],
          programs: [],
          totalCount: 0,
          totalPages: 1,
          currentPage: dto.page || 1,
        };
      }

      const accessibleGodowns = await this.godownRepository.getAllGodownsByQuery(godownQuery);
      const accessibleGodownIds = accessibleGodowns.map((g) => g._id.toString());

      if (reqAdmin.role !== SuperAdmin.SUPER_ADMIN && accessibleGodownIds.length === 0) {
        return {
          challans: [],
          programs: [],
          totalCount: 0,
          totalPages: 1,
          currentPage: dto.page || 1,
        };
      }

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

      // Godown filter (supports companyGodownId or godownId)
      const targetGodownIdInput = dto.companyGodownId || dto.godownId;

      if (targetGodownIdInput && targetGodownIdInput.trim().length > 0) {
        const targetGodown = await this.godownRepository.findGodownById(targetGodownIdInput.trim());
        if (!targetGodown || targetGodown.isDeleted) {
          return {
            challans: [],
            programs: [],
            totalCount: 0,
            totalPages: 1,
            currentPage: dto.page || 1,
          };
        }
        const canAccess = compareAdminAndGodownLocation(reqAdmin, targetGodown);
        if (!canAccess) {
          return {
            challans: [],
            programs: [],
            totalCount: 0,
            totalPages: 1,
            currentPage: dto.page || 1,
          };
        }

        const godownObjectId = generateObjectId(targetGodownIdInput.trim());
        filterQuery.$or = [
          { companyGodownId: godownObjectId },
          { "consignor.godownId": godownObjectId },
          { "consignee.godownId": godownObjectId },
          { "knittingDetails.godownId": godownObjectId },
        ];
      } else if (reqAdmin.role !== SuperAdmin.SUPER_ADMIN) {
        const accessibleObjectIds = accessibleGodownIds.map((id) => generateObjectId(id));
        filterQuery.$or = [
          { companyGodownId: { $in: accessibleObjectIds } },
          { "consignor.godownId": { $in: accessibleObjectIds } },
          { "consignee.godownId": { $in: accessibleObjectIds } },
          { "knittingDetails.godownId": { $in: accessibleObjectIds } },
        ];
      }

      // Default the initial list to the current calendar month; explicit dates override either bound.
      const now = new Date();
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
      const nextMonthStart = new Date(now.getFullYear(), now.getMonth() + 1, 1);
      const from = dto.fromDate ? parseVoucherDate(dto.fromDate) : monthStart;
      const to = dto.toDate ? parseVoucherDate(dto.toDate) : new Date(nextMonthStart.getTime() - 1);
      if (dto.fromDate) from.setUTCHours(0, 0, 0, 0);
      if (dto.toDate) to.setUTCHours(23, 59, 59, 999);
      filterQuery.date = { $gte: from, $lte: to };
      if (dto.itemId) filterQuery["items.itemId"] = generateObjectId(dto.itemId);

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
