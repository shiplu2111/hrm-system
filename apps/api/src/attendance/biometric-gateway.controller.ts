import {
  Body,
  Controller,
  Headers,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../common/decorators/public.decorator';
import {
  BiometricGatewayService,
  type NormalizedBiometricPunch,
} from './biometric-gateway.service';

@ApiTags('biometric-gateway')
@Controller('integrations/biometric')
export class BiometricGatewayController {
  constructor(private readonly gateway: BiometricGatewayService) {}

  @Public()
  @Post('push')
  @ApiOperation({
    summary:
      'Authenticated biometric/RFID terminal punch push endpoint (x-device-token)',
  })
  async pushJson(
    @Headers('x-device-token') deviceToken: string,
    @Body()
    body: {
      deviceId?: string;
      deviceIdentifier?: string;
      punches?: NormalizedBiometricPunch[];
      zktecoRaw?: string;
    },
  ) {
    return {
      data: await this.gateway.ingestFromHardwareWebhook({
        deviceToken,
        deviceId: body.deviceId,
        deviceIdentifier: body.deviceIdentifier,
        punches: body.punches,
        zktecoRaw: body.zktecoRaw,
      }),
    };
  }

  @Public()
  @Post('zkteco/iclock/cdata')
  @ApiOperation({
    summary:
      'ZKTeco ADMS push protocol endpoint for ATTLOG tab-separated punch streams',
  })
  async pushZktecoCdata(
    @Headers('x-device-token') deviceToken: string,
    @Query('SN') serialNumber: string,
    @Body() body: string | { cdata?: string },
  ) {
    const raw =
      typeof body === 'string'
        ? body
        : typeof body?.cdata === 'string'
          ? body.cdata
          : '';
    return {
      data: await this.gateway.ingestFromHardwareWebhook({
        deviceToken,
        deviceIdentifier: serialNumber,
        zktecoRaw: raw,
      }),
    };
  }
}
