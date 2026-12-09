import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { PaymentReturnComponent } from './payment-return.component';

const routes: Routes = [{ path: '', component: PaymentReturnComponent }];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class PaymentReturnRoutingModule {}
