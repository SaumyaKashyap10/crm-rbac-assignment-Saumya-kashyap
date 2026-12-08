import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

export class UpdateOrganisationDto {
  @IsString()
  @IsNotEmpty({ message: 'Organisation name is required' })
  @MinLength(2, { message: 'Organisation name must be at least 2 characters' })
  @MaxLength(100)
  name!: string;
}
