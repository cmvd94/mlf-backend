import { injectable } from "tsyringe";
import { GetProcessProgramByIdUseCase } from "@/application/useCases/admin/ProcessProgram/GetProcessProgramByIdUseCase";

@injectable()
export class GetDeliveryChallanByIdUseCase extends GetProcessProgramByIdUseCase {}
