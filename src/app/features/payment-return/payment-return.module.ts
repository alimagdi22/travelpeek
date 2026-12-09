import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';

import { PaymentReturnRoutingModule } from './payment-return-routing.module';
import { PaymentReturnComponent } from './payment-return.component';

@NgModule({
  declarations: [PaymentReturnComponent],
  imports: [CommonModule, PaymentReturnRoutingModule, TranslateModule],
})
export class PaymentReturnModule {}
