import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { RawResponse } from '../common/decorators/auth-flags.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator';
import { AuthenticatedUser } from '../common/types/authenticated-user.interface';
import { PERMISSION_KEYS } from '../permissions/permission-registry';
import {
  AssignLeadDto,
  CreateLeadDto,
  QueryLeadsDto,
  UpdateLeadDto,
} from './dto/lead.dto';
import { LeadsService } from './leads.service';

@Controller('leads')
export class LeadsController {
  constructor(private readonly leadsService: LeadsService) {}

  @Get()
  @RequirePermissions(PERMISSION_KEYS.LEADS_VIEW)
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryLeadsDto,
  ) {
    return this.leadsService.findAll(user, query);
  }

  @Get('export')
  @RawResponse()
  @RequirePermissions(PERMISSION_KEYS.LEADS_EXPORT)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="leadzam-leads.csv"')
  exportCsv(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryLeadsDto,
  ) {
    return this.leadsService.exportCsv(user, query);
  }

  @Get(':id')
  @RequirePermissions(PERMISSION_KEYS.LEADS_VIEW)
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.leadsService.findOne(user, id);
  }

  @Post()
  @RequirePermissions(PERMISSION_KEYS.LEADS_CREATE)
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateLeadDto) {
    return this.leadsService.create(user, dto);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSION_KEYS.LEADS_EDIT)
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateLeadDto,
  ) {
    return this.leadsService.update(user, id, dto);
  }

  @Patch(':id/assign')
  @RequirePermissions(PERMISSION_KEYS.LEADS_ASSIGN)
  assign(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignLeadDto,
  ) {
    return this.leadsService.assign(user, id, dto);
  }

  @Delete(':id')
  @RequirePermissions(PERMISSION_KEYS.LEADS_DELETE)
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.leadsService.remove(user, id);
  }
}
