import { LeadVisibility } from '@prisma/client';
import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class UpdateRoleDto {
  @IsOptional()
  @IsString()
  @MinLength(2, { message: 'Role name must be at least 2 characters' })
  @MaxLength(60, { message: 'Role name must be at most 60 characters' })
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;

  @IsOptional()
  @IsEnum(LeadVisibility, {
    message: 'Lead visibility must be ASSIGNED_ONLY or ALL_ORG',
  })
  leadVisibility?: LeadVisibility;

  @IsOptional()
  @IsArray({ message: 'Permissions must be an array of permission keys' })
  @ArrayMinSize(1, { message: 'Select at least one permission for the role' })
  @ArrayUnique({ message: 'Duplicate permission keys are not allowed' })
  @IsString({ each: true })
  permissions?: string[];
}
