import { inject, injectable } from "tsyringe";
import { Logger } from "winston";
import { NextFunction, Request, Response } from "express";
import {
  IsAdminAuthenticated,
  AdminRoleGuard,
} from "@/application/decorators/adminDefineMetadata";
import { BasePath } from "@/application/decorators/basePath";
import { Get, Post, Delete, Patch } from "@/application/decorators/HttpMethods";
import {
  Body,
  Params,
  Query,
  ReqAdmin,
  Req,
  Res,
  Next,
} from "@/application/decorators/HttpParams";
import { ROLE_GUARD_ALL } from "@/shared/constants/adminRoleGuardType";
import { AdminErrorStage } from "@/shared/constants/errorStage";
import { sendErrorResponse } from "@/shared/utils/sendErrorResponse";
import { sendResponse } from "@/shared/utils/responseUtil";
import { ValidateSchema } from "@/application/decorators/validateSchemaDefineMetadata";
import { ReqAdminDTO } from "@/shared/dto/admin/reqAdminDTO";

import {
  CreatePurchaseOrderRouteSchema,
  DeletePurchaseOrderRouteSchema,
  GetPurchaseOrderByIdRouteSchema,
  GetPurchaseOrderListRouteSchema,
  UpdatePurchaseOrderRouteSchema,
} from "@/shared/validation/admin/purchaseOrder/purchaseOrderValidation";

import { CreatePurchaseOrderUseCase } from "@/application/useCases/admin/PurchaseOrder/CreatePurchaseOrderUseCase";
import { UpdatePurchaseOrderUseCase } from "@/application/useCases/admin/PurchaseOrder/UpdatePurchaseOrderUseCase";
import { GetPurchaseOrderListUseCase } from "@/application/useCases/admin/PurchaseOrder/GetPurchaseOrderListUseCase";
import {
  GetPurchaseOrderByIdUseCase,
  DeletePurchaseOrderUseCase,
} from "@/application/useCases/admin/PurchaseOrder/PurchaseOrderDetailsUseCases";

import {
  CreatePurchaseOrderDTO,
  UpdatePurchaseOrderDTO,
  GetPurchaseOrderListQueryDTO,
} from "@/shared/dto/admin/purchaseOrderDTO";

@injectable()
@BasePath("/admin/purchase-order")
export class PurchaseOrderController {
  constructor(
    @inject(CreatePurchaseOrderUseCase) private createPurchaseOrderUseCase: CreatePurchaseOrderUseCase,
    @inject(UpdatePurchaseOrderUseCase) private updatePurchaseOrderUseCase: UpdatePurchaseOrderUseCase,
    @inject(GetPurchaseOrderListUseCase) private getPurchaseOrderListUseCase: GetPurchaseOrderListUseCase,
    @inject(GetPurchaseOrderByIdUseCase) private getPurchaseOrderByIdUseCase: GetPurchaseOrderByIdUseCase,
    @inject(DeletePurchaseOrderUseCase) private deletePurchaseOrderUseCase: DeletePurchaseOrderUseCase,
    @inject("AdminLogger") private logger: Logger
  ) {}

  @Post("/create")
  @ValidateSchema(CreatePurchaseOrderRouteSchema)
  @IsAdminAuthenticated()
  @AdminRoleGuard(ROLE_GUARD_ALL)
  public async createPurchaseOrder(
    @Body() body: CreatePurchaseOrderDTO,
    @ReqAdmin() reqAdmin: ReqAdminDTO,
    @Req() req: Request,
    @Res() res: Response,
    @Next() next: NextFunction
  ) {
    try {
      const result = await this.createPurchaseOrderUseCase.execute(body, reqAdmin);
      res.status(200).json(sendResponse(req, "PURCHASE_ORDER.CREATED", this.logger, result));
    } catch (error) {
      sendErrorResponse(req, res, next, error, AdminErrorStage.PurchaseOrderController, this.logger);
    }
  }

  @Patch("/update/:id")
  @ValidateSchema(UpdatePurchaseOrderRouteSchema)
  @IsAdminAuthenticated()
  @AdminRoleGuard(ROLE_GUARD_ALL)
  public async updatePurchaseOrder(
    @Params() params: { id: string },
    @Body() body: UpdatePurchaseOrderDTO,
    @ReqAdmin() reqAdmin: ReqAdminDTO,
    @Req() req: Request,
    @Res() res: Response,
    @Next() next: NextFunction
  ) {
    try {
      const result = await this.updatePurchaseOrderUseCase.execute(params.id, body, reqAdmin);
      res.status(200).json(sendResponse(req, "PURCHASE_ORDER.UPDATED", this.logger, result));
    } catch (error) {
      sendErrorResponse(req, res, next, error, AdminErrorStage.PurchaseOrderController, this.logger);
    }
  }

  @Get("/list")
  @ValidateSchema(GetPurchaseOrderListRouteSchema)
  @IsAdminAuthenticated()
  @AdminRoleGuard(ROLE_GUARD_ALL)
  public async getPurchaseOrderList(
    @Query() query: GetPurchaseOrderListQueryDTO,
    @ReqAdmin() reqAdmin: ReqAdminDTO,
    @Req() req: Request,
    @Res() res: Response,
    @Next() next: NextFunction
  ) {
    try {
      const result = await this.getPurchaseOrderListUseCase.execute(query, reqAdmin);
      res.status(200).json(sendResponse(req, "PURCHASE_ORDER.LIST_FETCHED", this.logger, result));
    } catch (error) {
      sendErrorResponse(req, res, next, error, AdminErrorStage.PurchaseOrderController, this.logger);
    }
  }

  @Get("/get-a-purchase-order/:id")
  @ValidateSchema(GetPurchaseOrderByIdRouteSchema)
  @IsAdminAuthenticated()
  @AdminRoleGuard(ROLE_GUARD_ALL)
  public async getPurchaseOrderById(
    @Params() params: { id: string },
    @ReqAdmin() reqAdmin: ReqAdminDTO,
    @Req() req: Request,
    @Res() res: Response,
    @Next() next: NextFunction
  ) {
    try {
      const result = await this.getPurchaseOrderByIdUseCase.execute(params.id, reqAdmin);
      res.status(200).json(sendResponse(req, "PURCHASE_ORDER.FETCHED", this.logger, result));
    } catch (error) {
      sendErrorResponse(req, res, next, error, AdminErrorStage.PurchaseOrderController, this.logger);
    }
  }

  @Delete("/delete/:id")
  @ValidateSchema(DeletePurchaseOrderRouteSchema)
  @IsAdminAuthenticated()
  @AdminRoleGuard(ROLE_GUARD_ALL)
  public async deletePurchaseOrder(
    @Params() params: { id: string },
    @ReqAdmin() reqAdmin: ReqAdminDTO,
    @Req() req: Request,
    @Res() res: Response,
    @Next() next: NextFunction
  ) {
    try {
      const result = await this.deletePurchaseOrderUseCase.execute(params.id, reqAdmin);
      res.status(200).json(sendResponse(req, "PURCHASE_ORDER.DELETED", this.logger, result));
    } catch (error) {
      sendErrorResponse(req, res, next, error, AdminErrorStage.PurchaseOrderController, this.logger);
    }
  }
}
