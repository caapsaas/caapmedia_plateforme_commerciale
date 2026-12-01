import { IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../../common/pagination/dto/pagination-query.dto';

export class FindInvoicesDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  orderId?: string;
}
