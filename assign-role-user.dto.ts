import { IsNotEmpty, IsUUID } from 'class-validator';

export class AssignRoleUserDto {
  @IsUUID('4', { message: 'Valid userId is required' })
  @IsNotEmpty()
  userId!: string;
}
