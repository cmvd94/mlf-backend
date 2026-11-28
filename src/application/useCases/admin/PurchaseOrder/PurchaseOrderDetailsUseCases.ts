import { inject, injectable } from "tsyringe";
import { Logger } from "winston";
import { PurchaseOrderRepository } from "@/infrastructure/repositories/admin/PurchaseOrderRepository";
import { GodownRepository } from "@/infrastructure/repositories/admin/GodownRepository";
import { ReqAdminDTO } from "@/shared/dto/admin/reqAdminDTO";
import { compareAdminAndGodownLocation, validateStockModificationAccessWithFetch } from "@/shared/utils/godownQueryHelper";
import { ErrorHandler } from "@/shared/utils/ErrorHandler";
import { AdminErrorStage } from "@/shared/constants/errorStage";
import HttpException from "@/shared/exceptions/HttpException";
import { ERROR_CODES, ERROR_MESSAGES } from "@/shared/constants/errorCodesMessages";

@injectable()
export class GetPurchaseOrderByIdUseCase {
  constructor(
    @inject(PurchaseOrderRepository) private purchaseOrderRepository: PurchaseOrderRepository,
    @inject(GodownRepository) private godownRepository: GodownRepository,
    @inject("AdminLogger") private logger: Logger
  ) {}

  async execute(id: string, reqAdmin: ReqAdminDTO) {
    try {
      const po: any = await this.purchaseOrderRepository.getPurchaseOrderById(id);
      if (!po) {
        throw new HttpException(404, ERROR_MESSAGES.PURCHASE_ORDER_NOT_FOUND, ERROR_CODES.PURCHASE_ORDER_NOT_FOUND);
      }

      if (po.companyGodownId) {
        const hasCompanyAccess = await validateStockModificationAccessWithFetch(
          reqAdmin,
          po.companyGodownId,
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

      if (po.godownId) {
        const hasAccess = compareAdminAndGodownLocation(reqAdmin, po.godownId as any);
        if (!hasAccess) {
          throw new HttpException(
            403,
            ERROR_MESSAGES.GODOWN_ACCESS_DENIED,
            ERROR_CODES.GODOWN_ACCESS_DENIED
          );
        }
      }

      if (po.items && po.items.length > 0) {
        for (const it of po.items) {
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
      }

      if ((!po.items || po.items.length === 0) && po.itemId) {
        po.items = [
          {
            itemId: po.itemId,
            godownId: po.godownId,
            uomId: po.uomId,
            uomQuantity: po.uomQuantity ?? po.actualQuantity ?? 1,
            actualQuantity: po.actualQuantity ?? 0,
            billedQuantity: po.billedQuantity ?? 0,
            rate: po.rate ?? 0,
            perId: po.perId,
            amount: po.amount ?? 0,
          },
        ];
      }

      po.poNumber = po.purchaseOrderNumber;
      return po;
    } catch (error) {
      ErrorHandler.handleError(error, AdminErrorStage.PurchaseOrderUseCase, this.logger);
    }
  }
}

@injectable()
export class DeletePurchaseOrderUseCase {
  constructor(
    @inject(PurchaseOrderRepository) private purchaseOrderRepository: PurchaseOrderRepository,
    @inject(GodownRepository) private godownRepository: GodownRepository,
    @inject("AdminLogger") private logger: Logger
  ) {}

  async execute(id: string, reqAdmin: ReqAdminDTO) {
    try {
      const existingPO: any = await this.purchaseOrderRepository.getPurchaseOrderById(id);
      if (!existingPO || existingPO.isDeleted) {
        throw new HttpException(404, ERROR_MESSAGES.PURCHASE_ORDER_NOT_FOUND, ERROR_CODES.PURCHASE_ORDER_NOT_FOUND);
      }

      const targetCompanyGodown = existingPO.companyGodownId || existingPO.godownId;
      if (targetCompanyGodown) {
        const hasAccess = await validateStockModificationAccessWithFetch(
          reqAdmin,
          targetCompanyGodown,
          this.godownRepository
        );
        if (!hasAccess) {
          throw new HttpException(
            403,
            ERROR_MESSAGES.STOCK_MODIFICATION_DENIED,
            ERROR_CODES.GODOWN_ACCESS_DENIED
          );
        }
      }

      if (existingPO.items && existingPO.items.length > 0) {
        for (const it of existingPO.items) {
          const itemGodown = it.godownId || existingPO.godownId;
          if (itemGodown) {
            const hasAccess = compareAdminAndGodownLocation(reqAdmin, itemGodown as any);
            if (!hasAccess) {
              throw new HttpException(
                403,
                ERROR_MESSAGES.GODOWN_ACCESS_DENIED,
                ERROR_CODES.GODOWN_ACCESS_DENIED
              );
            }
          }
        }
      }

      // Note: This operation does NOT affect stock!
      await this.purchaseOrderRepository.deletePurchaseOrder(id, reqAdmin.userId);

      return { success: true };
    } catch (error) {
      ErrorHandler.handleError(error, AdminErrorStage.PurchaseOrderUseCase, this.logger);
    }
  }
}
