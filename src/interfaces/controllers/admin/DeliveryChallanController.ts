import { inject, injectable } from "tsyringe";
import { Logger } from "winston";
import { NextFunction, Request, Response } from "express";
import {
  IsAdminAuthenticated,
  AdminRoleGuard,
} from "@/application/decorators/adminDefineMetadata";
import { BasePath } from "@/application/decorators/basePath";
import { Get, Post, Put, Delete } from "@/application/decorators/HttpMethods";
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
  CreateDeliveryChallanRouteSchema,
  UpdateDeliveryChallanRouteSchema,
  DeleteDeliveryChallanRouteSchema,
  GetDeliveryChallanByIdRouteSchema,
  GetDeliveryChallanListRouteSchema,
} from "@/shared/validation/admin/deliveryChallan/deliveryChallanValidation";

import { CreateDeliveryChallanUseCase } from "@/application/useCases/admin/DeliveryChallan/CreateDeliveryChallanUseCase";
import { GetDeliveryChallanListUseCase } from "@/application/useCases/admin/DeliveryChallan/GetDeliveryChallanListUseCase";
import { GetDeliveryChallanByIdUseCase } from "@/application/useCases/admin/DeliveryChallan/GetDeliveryChallanByIdUseCase";
import { UpdateDeliveryChallanUseCase } from "@/application/useCases/admin/DeliveryChallan/UpdateDeliveryChallanUseCase";
import { DeleteDeliveryChallanUseCase } from "@/application/useCases/admin/DeliveryChallan/DeleteDeliveryChallanUseCase";

import {
  CreateDeliveryChallanDTO,
  UpdateDeliveryChallanDTO,
  GetDeliveryChallanListQueryDTO,
} from "@/shared/dto/admin/deliveryChallanDTO";

@injectable()
@BasePath("/admin/delivery-challan")
export class DeliveryChallanController {
  constructor(
    @inject(CreateDeliveryChallanUseCase) private createDeliveryChallanUseCase: CreateDeliveryChallanUseCase,
    @inject(GetDeliveryChallanListUseCase) private getDeliveryChallanListUseCase: GetDeliveryChallanListUseCase,
    @inject(GetDeliveryChallanByIdUseCase) private getDeliveryChallanByIdUseCase: GetDeliveryChallanByIdUseCase,
    @inject(UpdateDeliveryChallanUseCase) private updateDeliveryChallanUseCase: UpdateDeliveryChallanUseCase,
    @inject(DeleteDeliveryChallanUseCase) private deleteDeliveryChallanUseCase: DeleteDeliveryChallanUseCase,
    @inject("AdminLogger") private logger: Logger
  ) {}

  @Post("/create")
  @ValidateSchema(CreateDeliveryChallanRouteSchema)
  @IsAdminAuthenticated()
  @AdminRoleGuard(ROLE_GUARD_ALL)
  public async createDeliveryChallan(
    @Body() body: CreateDeliveryChallanDTO,
    @ReqAdmin() reqAdmin: ReqAdminDTO,
    @Req() req: Request,
    @Res() res: Response,
    @Next() next: NextFunction
  ) {
    try {
      const result = await this.createDeliveryChallanUseCase.execute(body, reqAdmin);
      res.status(200).json(sendResponse(req, "DELIVERY_CHALLAN.CREATED", this.logger, result));
    } catch (error) {
      sendErrorResponse(req, res, next, error, AdminErrorStage.DeliveryChallanController, this.logger);
    }
  }

  @Get("/list")
  @ValidateSchema(GetDeliveryChallanListRouteSchema)
  @IsAdminAuthenticated()
  @AdminRoleGuard(ROLE_GUARD_ALL)
  public async getDeliveryChallanList(
    @Query() query: GetDeliveryChallanListQueryDTO,
    @ReqAdmin() reqAdmin: ReqAdminDTO,
    @Req() req: Request,
    @Res() res: Response,
    @Next() next: NextFunction
  ) {
    try {
      const result = await this.getDeliveryChallanListUseCase.execute(query, reqAdmin);
      res.status(200).json(sendResponse(req, "DELIVERY_CHALLAN.LIST_FETCHED", this.logger, result));
    } catch (error) {
      sendErrorResponse(req, res, next, error, AdminErrorStage.DeliveryChallanController, this.logger);
    }
  }

  @Get("/:id")
  @ValidateSchema(GetDeliveryChallanByIdRouteSchema)
  @IsAdminAuthenticated()
  @AdminRoleGuard(ROLE_GUARD_ALL)
  public async getDeliveryChallanById(
    @Params() params: { id: string },
    @ReqAdmin() reqAdmin: ReqAdminDTO,
    @Req() req: Request,
    @Res() res: Response,
    @Next() next: NextFunction
  ) {
    try {
      const result = await this.getDeliveryChallanByIdUseCase.execute(params.id, reqAdmin);
      res.status(200).json(sendResponse(req, "DELIVERY_CHALLAN.FETCHED", this.logger, result));
    } catch (error) {
      sendErrorResponse(req, res, next, error, AdminErrorStage.DeliveryChallanController, this.logger);
    }
  }

  @Put("/update/:id")
  @ValidateSchema(UpdateDeliveryChallanRouteSchema)
  @IsAdminAuthenticated()
  @AdminRoleGuard(ROLE_GUARD_ALL)
  public async updateDeliveryChallan(
    @Params() params: { id: string },
    @Body() body: UpdateDeliveryChallanDTO,
    @ReqAdmin() reqAdmin: ReqAdminDTO,
    @Req() req: Request,
    @Res() res: Response,
    @Next() next: NextFunction
  ) {
    try {
      const result = await this.updateDeliveryChallanUseCase.execute(params.id, body, reqAdmin);
      res.status(200).json(sendResponse(req, "DELIVERY_CHALLAN.UPDATED", this.logger, result));
    } catch (error) {
      sendErrorResponse(req, res, next, error, AdminErrorStage.DeliveryChallanController, this.logger);
    }
  }

  @Delete("/delete/:id")
  @ValidateSchema(DeleteDeliveryChallanRouteSchema)
  @IsAdminAuthenticated()
  @AdminRoleGuard(ROLE_GUARD_ALL)
  public async deleteDeliveryChallan(
    @Params() params: { id: string },
    @ReqAdmin() reqAdmin: ReqAdminDTO,
    @Req() req: Request,
    @Res() res: Response,
    @Next() next: NextFunction
  ) {
    try {
      const result = await this.deleteDeliveryChallanUseCase.execute(params.id, reqAdmin);
      res.status(200).json(sendResponse(req, "DELIVERY_CHALLAN.DELETED", this.logger, result));
    } catch (error) {
      sendErrorResponse(req, res, next, error, AdminErrorStage.DeliveryChallanController, this.logger);
    }
  }
}
