import { BadRequestException, Body, Controller, HttpCode, Module, NotFoundException, Post } from '@nestjs/common';
import { isPlpHibernating } from './plp-access';
import { calculateProgress } from './progress';

@Controller('fidelizacion')
class LoyaltyController {
  @Post('progreso')
  @HttpCode(200)
  progress(@Body() body: unknown) {
    if (isPlpHibernating()) throw new NotFoundException();
    if (typeof body !== 'object' || body === null || !('ventas' in body)) {
      throw new BadRequestException('Envía las ventas del semestre en pesos colombianos.');
    }

    const sales = body.ventas;
    const level = 'nivel' in body ? body.nivel : null;
    if (typeof sales !== 'number' || !Number.isFinite(sales)) {
      throw new BadRequestException('Las ventas deben ser un número finito.');
    }
    if (level !== null && typeof level !== 'string') {
      throw new BadRequestException('El nivel debe ser texto o null.');
    }

    return calculateProgress(sales, level);
  }
}

@Module({ controllers: [LoyaltyController] })
export class LoyaltyModule {}
