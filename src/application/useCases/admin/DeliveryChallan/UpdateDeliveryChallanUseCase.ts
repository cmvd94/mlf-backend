import { injectable } from "tsyringe";
import { UpdateProcessProgramUseCase } from "@/application/useCases/admin/ProcessProgram/UpdateProcessProgramUseCase";

@injectable()
export class UpdateDeliveryChallanUseCase extends UpdateProcessProgramUseCase {}
