import { inject, injectable } from "tsyringe";
import { Logger } from "winston";
import { ProformaInvoiceRepository } from "@/infrastructure/repositories/admin/ProformaInvoiceRepository";
import { GodownRepository } from "@/infrastructure/repositories/admin/GodownRepository";
import { PartyRepository } from "@/infrastructure/repositories/admin/PartyRepository";
import { GetProformaInvoiceListQueryDTO } from "@/shared/dto/admin/proformaInvoiceDTO";
import { ReqAdminDTO } from "@/shared/dto/admin/reqAdminDTO";
import { SuperAdmin } from "@/shared/constants/adminRole";
import { generateGodownQuery, compareAdminAndGodownLocation } from "@/shared/utils/godownQueryHelper";
import { generateObjectId } from "@/shared/utils/generateObjectId";
import { ErrorHandler } from "@/shared/utils/ErrorHandler";
import { AdminErrorStage } from "@/shared/constants/errorStage";

@injectable()
export class GetProformaInvoiceListUseCase {
  constructor(
    @inject(ProformaInvoiceRepository) private proformaInvoiceRepository: ProformaInvoiceRepository,
    @inject(GodownRepository) private godownRepository: GodownRepository,
    @inject(PartyRepository) private partyRepository: PartyRepository,
    @inject("AdminLogger") private logger: Logger
  ) {}

  async execute(dto: GetProformaInvoiceListQueryDTO, reqAdmin: ReqAdminDTO) {
    try {
      const page = Number(dto.page) || 1;
      const limit = Number(dto.limit) || 20;
      const query: any = {};

      const targetGodownIdInput = dto.companyGodownId || dto.godownId;

      if (reqAdmin.role === SuperAdmin.SUPER_ADMIN) {
        if (targetGodownIdInput) {
          const targetObjId = generateObjectId(targetGodownIdInput);
          query.$or = [
            { companyGodownId: targetObjId },
            { "items.godownId": targetObjId },
          ];
        }
      } else {
        const { query: godownQuery, hasAccess } = generateGodownQuery({}, reqAdmin);
        if (!hasAccess) {
          return {
            proformaInvoices: [],
            pagination: {
              currentPage: 1,
              totalPages: 0,
              totalCount: 0,
              limit,
              hasNextPage: false,
              hasPrevPage: false,
            },
          };
        }

        if (targetGodownIdInput) {
          const targetGodown = await this.godownRepository.findGodownById(targetGodownIdInput);
          if (
            !targetGodown ||
            targetGodown.isDeleted ||
            !compareAdminAndGodownLocation(reqAdmin, targetGodown)
          ) {
            return {
              proformaInvoices: [],
              pagination: {
                currentPage: 1,
                totalPages: 0,
                totalCount: 0,
                limit,
                hasNextPage: false,
                hasPrevPage: false,
              },
            };
          }
          const targetObjId = generateObjectId(targetGodownIdInput);
          query.$or = [
            { companyGodownId: targetObjId },
            { "items.godownId": targetObjId },
          ];
        } else {
          const accessibleGodownIds = await this.godownRepository.getGodownIdsByQuery(godownQuery);
          query.$or = [
            { companyGodownId: { $in: accessibleGodownIds } },
            { "items.godownId": { $in: accessibleGodownIds } },
          ];
        }
      }

      if (dto.salesTypeId) {
        query.salesTypeId = generateObjectId(dto.salesTypeId);
      }

      if (dto.partyId) {
        query.partyId = generateObjectId(dto.partyId);
      }

      if (dto.itemId) {
        query.$and = query.$and || [];
        query.$and.push({ $or: [{ itemId: generateObjectId(dto.itemId) }, { "items.itemId": generateObjectId(dto.itemId) }] });
      }
      if (dto.isGstBill !== undefined) query.isGstBill = dto.isGstBill;

      const fromDate = dto.fromDate || dto.startDate;
      const toDate = dto.toDate || dto.endDate;
      const now = new Date();
      const defaultFrom = new Date(now.getFullYear(), now.getMonth(), 1);
      const defaultTo = new Date(now.getFullYear(), now.getMonth() + 1, 1);
      const effectiveFrom = fromDate ? new Date(fromDate) : defaultFrom;
      const effectiveTo = toDate ? new Date(toDate) : new Date(defaultTo.getTime() - 1);
      if (toDate) effectiveTo.setHours(23, 59, 59, 999);
      query.date = { $gte: effectiveFrom, $lte: effectiveTo };

      if (dto.search && dto.search.trim().length > 0) {
        const searchRegex = { $regex: dto.search.trim(), $options: "i" };
        const matchingParties = await this.partyRepository.findPartiesByNameOrCode(dto.search.trim());
        const matchingPartyIds = matchingParties.map((p: any) => p._id);

        const searchConditions: any[] = [
          { proformaInvoiceNumber: searchRegex },
          { dcNo: searchRegex },
          { narration: searchRegex },
          { notes: searchRegex },
          { "items.dcNo": searchRegex },
          { "items.lotNo": searchRegex },
        ];

        if (matchingPartyIds.length > 0) {
          searchConditions.push({ partyId: { $in: matchingPartyIds } });
        }

        if (query.$or) {
          query.$and = [...(query.$and || []), { $or: query.$or }, { $or: searchConditions }];
          delete query.$or;
        } else {
          query.$or = searchConditions;
        }
      }

      const { proformaInvoices, totalCount, totalPages, currentPage } =
        await this.proformaInvoiceRepository.getProformaInvoiceList(query, page, limit);

      return {
        proformaInvoices,
        pagination: {
          currentPage,
          totalPages,
          totalCount,
          limit,
          hasNextPage: currentPage < totalPages,
          hasPrevPage: currentPage > 1,
        },
      };
    } catch (error) {
      ErrorHandler.handleError(error, AdminErrorStage.ProformaInvoiceUseCase, this.logger);
    }
  }
}
