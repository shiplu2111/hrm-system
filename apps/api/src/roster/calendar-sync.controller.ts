import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { RequirePermission, SelfService } from '../rbac/require-permission.decorator';
import {
  CalendarSyncService,
  type CalendarSyncScope,
} from './calendar-sync.service';

@ApiTags('calendar-sync')
@Controller()
export class CalendarSyncController {
  constructor(private readonly calendarSync: CalendarSyncService) {}

  @Get('companies/:companyId/calendar-sync/feed-url')
  @ApiBearerAuth('access-token')
  @SelfService()
  @RequirePermission('leave', 'view')
  @ApiOperation({
    summary:
      'Get signed iCal / Google Calendar / Microsoft Outlook subscription URLs for leaves, holidays, and shifts',
  })
  async getFeedUrls(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Query('scope') scope: CalendarSyncScope = 'company',
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return {
      data: await this.calendarSync.getFeedLinks(companyId, scope, user),
    };
  }

  @Get('companies/:companyId/calendar-sync/export.ics')
  @ApiBearerAuth('access-token')
  @SelfService()
  @RequirePermission('leave', 'view')
  @ApiOperation({
    summary: 'Download an RFC 5545 .ics calendar file for leaves, holidays, and shifts',
  })
  async downloadIcs(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Query('scope') scope: CalendarSyncScope = 'company',
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ): Promise<void> {
    const file = await this.calendarSync.generateIcsForUser(companyId, scope, user);
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.status(200).send(file.ics);
  }

  @Public()
  @Get('integrations/calendar/feed.ics')
  @ApiOperation({
    summary: 'Public signed-token iCal feed for Google Calendar & Microsoft Outlook subscriptions',
  })
  async publicFeed(
    @Query('token') token: string,
    @Res() res: Response,
  ): Promise<void> {
    const ics = await this.calendarSync.generateIcsFromToken(token);
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.status(200).send(ics);
  }
}
