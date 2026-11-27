import { inject, injectable } from "tsyringe";
import { Logger } from "winston";
import { NextFunction, Request, Response } from "express";
import {
  IsAdminAuthenticated,
  AdminRoleGuard,
} from "@/application/decorators/adminDefineMetadata";
import { BasePath } from "@/application/decorators/basePath";
import { Get, Post, Patch, Delete } from "@/application/decorators/HttpMethods";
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
  CreateProformaInvoiceRouteSchema,
  UpdateProformaInvoiceRouteSchema,
  DeleteProformaInvoiceRouteSchema,
  GetProformaInvoiceByIdRouteSchema,
  GetProformaInvoiceListRouteSchema,
  GetAvailableStockForProformaInvoiceRouteSchema,
} from "@/shared/validation/admin/proformaInvoice/proformaInvoiceValidation";

import { CreateProformaInvoiceUseCase } from "@/application/useCases/admin/ProformaInvoice/CreateProformaInvoiceUseCase";
import { UpdateProformaInvoiceUseCase } from "@/application/useCases/admin/ProformaInvoice/UpdateProformaInvoiceUseCase";
import { GetProformaInvoiceListUseCase } from "@/application/useCases/admin/ProformaInvoice/GetProformaInvoiceListUseCase";
import {
  GetProformaInvoiceByIdUseCase,
  DeleteProformaInvoiceUseCase,
} from "@/application/useCases/admin/ProformaInvoice/ProformaInvoiceDetailsUseCases";
import { GetAvailableStockForProformaInvoiceUseCase } from "@/application/useCases/admin/ProformaInvoice/GetAvailableStockForProformaInvoiceUseCase";

import {
  CreateProformaInvoiceDTO,
  UpdateProformaInvoiceDTO,
  GetProformaInvoiceListQueryDTO,
  GetAvailableStockForProformaInvoiceQueryDTO,
} from "@/shared/dto/admin/proformaInvoiceDTO";

@injectable()
@BasePath("/admin/proforma-invoice")
export class ProformaInvoiceController {
  constructor(
    @inject(CreateProformaInvoiceUseCase) private createProformaInvoiceUseCase: CreateProformaInvoiceUseCase,
    @inject(UpdateProformaInvoiceUseCase) private updateProformaInvoiceUseCase: UpdateProformaInvoiceUseCase,
    @inject(GetProformaInvoiceListUseCase) private getProformaInvoiceListUseCase: GetProformaInvoiceListUseCase,
    @inject(GetProformaInvoiceByIdUseCase) private getProformaInvoiceByIdUseCase: GetProformaInvoiceByIdUseCase,
    @inject(DeleteProformaInvoiceUseCase) private deleteProformaInvoiceUseCase: DeleteProformaInvoiceUseCase,
    @inject(GetAvailableStockForProformaInvoiceUseCase) private getAvailableStockForProformaInvoiceUseCase: GetAvailableStockForProformaInvoiceUseCase,
    @inject("AdminLogger") private logger: Logger
  ) {}

  @Post("/create")
  @ValidateSchema(CreateProformaInvoiceRouteSchema)
  @IsAdminAuthenticated()
  @AdminRoleGuard(ROLE_GUARD_ALL)
  public async createProformaInvoice(
    @Body() body: CreateProformaInvoiceDTO,
    @ReqAdmin() reqAdmin: ReqAdminDTO,
    @Req() req: Request,
    @Res() res: Response,
    @Next() next: NextFunction
  ) {
    try {
      const result = await this.createProformaInvoiceUseCase.execute(body, reqAdmin);
      res.status(200).json(sendResponse(req, "PROFORMA_INVOICE.CREATED", this.logger, result));
    } catch (error) {
      sendErrorResponse(req, res, next, error, AdminErrorStage.ProformaInvoiceController, this.logger);
    }
  }

  @Patch("/update/:id")
  @ValidateSchema(UpdateProformaInvoiceRouteSchema)
  @IsAdminAuthenticated()
  @AdminRoleGuard(ROLE_GUARD_ALL)
  public async updateProformaInvoice(
    @Params() params: { id: string },
    @Body() body: UpdateProformaInvoiceDTO,
    @ReqAdmin() reqAdmin: ReqAdminDTO,
    @Req() req: Request,
    @Res() res: Response,
    @Next() next: NextFunction
  ) {
    try {
      const result = await this.updateProformaInvoiceUseCase.execute(params.id, body, reqAdmin);
      res.status(200).json(sendResponse(req, "PROFORMA_INVOICE.UPDATED", this.logger, result));
    } catch (error) {
      sendErrorResponse(req, res, next, error, AdminErrorStage.ProformaInvoiceController, this.logger);
    }
  }

  @Get("/list")
  @ValidateSchema(GetProformaInvoiceListRouteSchema)
  @IsAdminAuthenticated()
  @AdminRoleGuard(ROLE_GUARD_ALL)
  public async getProformaInvoiceList(
    @Query() query: GetProformaInvoiceListQueryDTO,
    @ReqAdmin() reqAdmin: ReqAdminDTO,
    @Req() req: Request,
    @Res() res: Response,
    @Next() next: NextFunction
  ) {
    try {
      const result = await this.getProformaInvoiceListUseCase.execute(query, reqAdmin);
      res.status(200).json(sendResponse(req, "PROFORMA_INVOICE.LIST_FETCHED", this.logger, result));
    } catch (error) {
      sendErrorResponse(req, res, next, error, AdminErrorStage.ProformaInvoiceController, this.logger);
    }
  }

  @Get("/available-stock")
  @ValidateSchema(GetAvailableStockForProformaInvoiceRouteSchema)
  @IsAdminAuthenticated()
  @AdminRoleGuard(ROLE_GUARD_ALL)
  public async getAvailableStock(
    @Query() query: GetAvailableStockForProformaInvoiceQueryDTO,
    @ReqAdmin() reqAdmin: ReqAdminDTO,
    @Req() req: Request,
    @Res() res: Response,
    @Next() next: NextFunction
  ) {
    try {
      const result = await this.getAvailableStockForProformaInvoiceUseCase.execute(query, reqAdmin);
      res.status(200).json(sendResponse(req, "PROFORMA_INVOICE.AVAILABLE_STOCK_FETCHED", this.logger, result));
    } catch (error) {
      sendErrorResponse(req, res, next, error, AdminErrorStage.ProformaInvoiceController, this.logger);
    }
  }

  @Get("/get-a-proforma-invoice/:id")
  @ValidateSchema(GetProformaInvoiceByIdRouteSchema)
  @IsAdminAuthenticated()
  @AdminRoleGuard(ROLE_GUARD_ALL)
  public async getProformaInvoiceById(
    @Params() params: { id: string },
    @ReqAdmin() reqAdmin: ReqAdminDTO,
    @Req() req: Request,
    @Res() res: Response,
    @Next() next: NextFunction
  ) {
    try {
      const result = await this.getProformaInvoiceByIdUseCase.execute(params.id, reqAdmin);
      res.status(200).json(sendResponse(req, "PROFORMA_INVOICE.FETCHED", this.logger, result));
    } catch (error) {
      sendErrorResponse(req, res, next, error, AdminErrorStage.ProformaInvoiceController, this.logger);
    }
  }

  @Delete("/delete/:id")
  @ValidateSchema(DeleteProformaInvoiceRouteSchema)
  @IsAdminAuthenticated()
  @AdminRoleGuard(ROLE_GUARD_ALL)
  public async deleteProformaInvoice(
    @Params() params: { id: string },
    @ReqAdmin() reqAdmin: ReqAdminDTO,
    @Req() req: Request,
    @Res() res: Response,
    @Next() next: NextFunction
  ) {
    try {
      const result = await this.deleteProformaInvoiceUseCase.execute(params.id, reqAdmin);
      res.status(200).json(sendResponse(req, "PROFORMA_INVOICE.DELETED", this.logger, result));
    } catch (error) {
      sendErrorResponse(req, res, next, error, AdminErrorStage.ProformaInvoiceController, this.logger);
    }
  }
}
