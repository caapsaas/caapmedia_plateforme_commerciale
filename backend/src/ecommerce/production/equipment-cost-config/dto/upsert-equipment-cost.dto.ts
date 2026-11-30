import { IsString, IsNotEmpty, IsNumber, Min } from 'class-validator';

export class UpsertEquipmentCostDto {
  // Equipment.id est un id préfixé custom (EQP-xxx), pas un UUID.
  @IsString()
  @IsNotEmpty()
  equipmentId: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  hourlyRate: number;
}
