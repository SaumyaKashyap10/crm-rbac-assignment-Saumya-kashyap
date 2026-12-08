import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { RequireOwner } from '../common/decorators/auth-flags.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator';
import { AuthenticatedUser } from '../common/types/authenticated-user.interface';
import { PERMISSION_KEYS } from '../permissions/permission-registry';
import { AssignRoleUserDto } from './dto/assign-role-user.dto';
import { CreateRoleDto } from './dto/create-role.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import { RolesService } from './roles.service';

@Controller('roles')
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Get()
  @RequirePermissions(PERMISSION_KEYS.ROLES_VIEW)
  findAll(@CurrentUser() user: AuthenticatedUser) {
    return this.rolesService.findAll(user);
  }

  @Get(':id')
  @RequirePermissions(PERMISSION_KEYS.ROLES_VIEW)
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.rolesService.findOne(user, id);
  }

  @Post()
  @RequireOwner()
  @RequirePermissions(PERMISSION_KEYS.ROLES_CREATE)
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateRoleDto) {
    return this.rolesService.create(user, dto);
  }

  @Patch(':id')
  @RequireOwner()
  @RequirePermissions(PERMISSION_KEYS.ROLES_EDIT)
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRoleDto,
  ) {
    return this.rolesService.update(user, id, dto);
  }

  @Delete(':id')
  @RequireOwner()
  @RequirePermissions(PERMISSION_KEYS.ROLES_DELETE)
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.rolesService.remove(user, id);
  }

  @Post(':id/assign')
  @RequireOwner()
  @RequirePermissions(PERMISSION_KEYS.ROLES_ASSIGN)
  assignToUser(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignRoleUserDto,
  ) {
    return this.rolesService.assignToUser(user, id, dto.userId);
  }
}
