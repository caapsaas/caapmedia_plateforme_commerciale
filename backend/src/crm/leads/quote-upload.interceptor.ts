import { Injectable } from '@nestjs/common';
import { OrderDesignUploadInterceptor } from '../../ecommerce/orders/order-design-upload.interceptor';

@Injectable()
export class PublicQuoteUploadInterceptor extends OrderDesignUploadInterceptor {
  protected override resolveScopeFolder(): string {
    return 'public-quotes';
  }
}
