import { injectable } from "tsyringe";
import { CreateProcessProgramUseCase } from "@/application/useCases/admin/ProcessProgram/CreateProcessProgramUseCase";

@injectable()
export class CreateDeliveryChallanUseCase extends CreateProcessProgramUseCase {}
