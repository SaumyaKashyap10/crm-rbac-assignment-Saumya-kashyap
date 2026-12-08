import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { RequireOwner } from '../common/decorators/auth-flags.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator';
import { AuthenticatedUser } from '../common/types/authenticated-user.interface';
import { PERMISSION_KEYS } from '../permissions/permission-registry';
import { CreateUserDto } from './dto/create-user.dto';
import {
  AssignUserRoleDto,
  UpdateUserDto,
  UpdateUserStatusDto,
} from './dto/update-user.dto';
import { UsersService } from './users.service';

@Controller('team')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('assignees')
  @RequirePermissions(PERMISSION_KEYS.LEADS_VIEW)
  findAssignees(@CurrentUser() user: AuthenticatedUser) {
    return this.usersService.findAssignees(user);
  }

  @Get()
  @RequirePermissions(PERMISSION_KEYS.TEAM_VIEW)
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query('search') search?: string,
  ) {
    return this.usersService.findAll(user, search);
  }

  @Get(':id')
  @RequirePermissions(PERMISSION_KEYS.TEAM_VIEW)
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.usersService.findOne(user, id);
  }

  @Post()
  @RequirePermissions(PERMISSION_KEYS.TEAM_CREATE)
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateUserDto) {
    return this.usersService.create(user, dto);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSION_KEYS.TEAM_EDIT)
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
  ) {
    return this.usersService.update(user, id, dto);
  }

  @Patch(':id/role')
  @RequireOwner()
  @RequirePermissions(PERMISSION_KEYS.TEAM_ASSIGN_ROLES)
  assignRole(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignUserRoleDto,
  ) {
    return this.usersService.assignRole(user, id, dto.roleId);
  }

  @Patch(':id/status')
  @RequirePermissions(PERMISSION_KEYS.TEAM_EDIT)
  updateStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserStatusDto,
  ) {
    return this.usersService.updateStatus(user, id, dto.isActive);
  }

  @Delete(':id')
  @RequirePermissions(PERMISSION_KEYS.TEAM_DELETE)
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.usersService.remove(user, id);
  }
}
