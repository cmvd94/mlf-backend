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
  CreateProcessProgramRouteSchema,
  GetProcessProgramListRouteSchema,
  GetProcessProgramByIdRouteSchema,
  UpdateProcessProgramRouteSchema,
  DeleteProcessProgramRouteSchema,
} from "@/shared/validation/admin/processProgram/processProgramValidation";
import { CreateProcessProgramUseCase } from "@/application/useCases/admin/ProcessProgram/CreateProcessProgramUseCase";
import { GetProcessProgramListUseCase } from "@/application/useCases/admin/ProcessProgram/GetProcessProgramListUseCase";
import { GetProcessProgramByIdUseCase } from "@/application/useCases/admin/ProcessProgram/GetProcessProgramByIdUseCase";
import { UpdateProcessProgramUseCase } from "@/application/useCases/admin/ProcessProgram/UpdateProcessProgramUseCase";
import { DeleteProcessProgramUseCase } from "@/application/useCases/admin/ProcessProgram/DeleteProcessProgramUseCase";
import {
  CreateProcessProgramDTO,
  UpdateProcessProgramDTO,
  GetProcessProgramListQueryDTO,
} from "@/shared/dto/admin/processProgramDTO";

@injectable()
@BasePath("/admin/process-program")
export class ProcessProgramController {
  constructor(
    @inject(CreateProcessProgramUseCase) private createProcessProgramUseCase: CreateProcessProgramUseCase,
    @inject(GetProcessProgramListUseCase) private getProcessProgramListUseCase: GetProcessProgramListUseCase,
    @inject(GetProcessProgramByIdUseCase) private getProcessProgramByIdUseCase: GetProcessProgramByIdUseCase,
    @inject(UpdateProcessProgramUseCase) private updateProcessProgramUseCase: UpdateProcessProgramUseCase,
    @inject(DeleteProcessProgramUseCase) private deleteProcessProgramUseCase: DeleteProcessProgramUseCase,
    @inject("AdminLogger") private logger: Logger
  ) {}

  @Post("/create")
  @ValidateSchema(CreateProcessProgramRouteSchema)
  @IsAdminAuthenticated()
  @AdminRoleGuard(ROLE_GUARD_ALL)
  public async createProcessProgram(
    @Body() body: CreateProcessProgramDTO,
    @ReqAdmin() reqAdmin: ReqAdminDTO,
    @Req() req: Request,
    @Res() res: Response,
    @Next() next: NextFunction
  ) {
    try {
      const result = await this.createProcessProgramUseCase.execute(body, reqAdmin);
      res.status(200).json(sendResponse(req, "PROCESS_PROGRAM.CREATED", this.logger, result));
    } catch (error) {
      sendErrorResponse(req, res, next, error, AdminErrorStage.ProcessProgramController, this.logger);
    }
  }

  @Get("/list")
  @ValidateSchema(GetProcessProgramListRouteSchema)
  @IsAdminAuthenticated()
  @AdminRoleGuard(ROLE_GUARD_ALL)
  public async getProcessProgramList(
    @Query() query: GetProcessProgramListQueryDTO,
    @ReqAdmin() reqAdmin: ReqAdminDTO,
    @Req() req: Request,
    @Res() res: Response,
    @Next() next: NextFunction
  ) {
    try {
      const result = await this.getProcessProgramListUseCase.execute(query, reqAdmin);
      res.status(200).json(sendResponse(req, "PROCESS_PROGRAM.LIST_FETCHED", this.logger, result));
    } catch (error) {
      sendErrorResponse(req, res, next, error, AdminErrorStage.ProcessProgramController, this.logger);
    }
  }

  @Get("/:id")
  @ValidateSchema(GetProcessProgramByIdRouteSchema)
  @IsAdminAuthenticated()
  @AdminRoleGuard(ROLE_GUARD_ALL)
  public async getProcessProgramById(
    @Params() params: { id: string },
    @ReqAdmin() reqAdmin: ReqAdminDTO,
    @Req() req: Request,
    @Res() res: Response,
    @Next() next: NextFunction
  ) {
    try {
      const result = await this.getProcessProgramByIdUseCase.execute(params.id, reqAdmin);
      res.status(200).json(sendResponse(req, "PROCESS_PROGRAM.FETCHED", this.logger, result));
    } catch (error) {
      sendErrorResponse(req, res, next, error, AdminErrorStage.ProcessProgramController, this.logger);
    }
  }

  @Put("/update/:id")
  @ValidateSchema(UpdateProcessProgramRouteSchema)
  @IsAdminAuthenticated()
  @AdminRoleGuard(ROLE_GUARD_ALL)
  public async updateProcessProgram(
    @Params() params: { id: string },
    @Body() body: UpdateProcessProgramDTO,
    @ReqAdmin() reqAdmin: ReqAdminDTO,
    @Req() req: Request,
    @Res() res: Response,
    @Next() next: NextFunction
  ) {
    try {
      const result = await this.updateProcessProgramUseCase.execute(params.id, body, reqAdmin);
      res.status(200).json(sendResponse(req, "PROCESS_PROGRAM.UPDATED", this.logger, result));
    } catch (error) {
      sendErrorResponse(req, res, next, error, AdminErrorStage.ProcessProgramController, this.logger);
    }
  }

  @Delete("/delete/:id")
  @ValidateSchema(DeleteProcessProgramRouteSchema)
  @IsAdminAuthenticated()
  @AdminRoleGuard(ROLE_GUARD_ALL)
  public async deleteProcessProgram(
    @Params() params: { id: string },
    @ReqAdmin() reqAdmin: ReqAdminDTO,
    @Req() req: Request,
    @Res() res: Response,
    @Next() next: NextFunction
  ) {
    try {
      const result = await this.deleteProcessProgramUseCase.execute(params.id, reqAdmin);
      res.status(200).json(sendResponse(req, "PROCESS_PROGRAM.DELETED", this.logger, result));
    } catch (error) {
      sendErrorResponse(req, res, next, error, AdminErrorStage.ProcessProgramController, this.logger);
    }
  }
}
