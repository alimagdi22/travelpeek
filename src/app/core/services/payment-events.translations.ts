export const PAYMENT_EVENTS_I18N = {
  en: {
    CHAT_CHECKOUT: {
      VERIFYING: 'Payment received. Verifying it and confirming your booking…',
      CONFIRMED: '🎉 Your booking is confirmed! Booking ID {{hg}}, PNR {{pnr}}.',
      TICKET_PENDING:
        'Your booking is confirmed and the ticket is being issued. Booking ID {{hg}}. The ticket number will appear once issuing completes.',
      PAYMENT_FAILED: 'The payment failed or was cancelled. You can try again from the payment card above.',
      ELSEWHERE: 'This booking is being confirmed in another window. I will keep you posted here.',
      CONFIRMED_ELSEWHERE: 'Your booking was confirmed in the other window. Check it there for the full details.',
      STUCK: 'We are confirming your booking manually. Please keep booking number {{hg}} as your reference.',
      CONTACT_SUPPORT:
        'We could not finish confirming the booking automatically. Please contact support and quote booking number {{hg}}.',
      TIMEOUT:
        'We did not receive a payment result for booking {{hg}}. Please contact support before paying again.',
      START_FAILED: "I couldn't start the payment. Please try again or choose another payment method.",
      OPEN_FAILED:
        "I couldn't open the payment page in a new tab. Please allow pop-ups for this site, then click “Try again” on the payment card.",
      PREPARING:
        "I've opened a new tab for the secure payment and I'm preparing your booking now. Please keep that tab open; the payment page will load there in a moment.",
      TAB_CLOSED: 'The payment tab was closed before the payment page loaded. Click “Try again” on the payment card when you are ready.',
      TAB_LOADING: 'Opening the secure payment page…',
      TAB_LOADING_HINT: 'Please keep this tab open. You will be redirected to the payment gateway in a moment.',
      BTN_RETRY: 'Try again',
      BTN_WAITING: 'Waiting for payment…',
      BTN_VERIFYING: 'Confirming booking…',
      BTN_DONE: 'Payment completed',
    },
  },
  ar: {
    CHAT_CHECKOUT: {
      VERIFYING: 'تم استلام الدفع. جارٍ التحقق منه وتأكيد حجزك…',
      CONFIRMED: '🎉 تم تأكيد حجزك! رقم الحجز {{hg}}، سجل بيانات المسافر {{pnr}}.',
      TICKET_PENDING:
        'تم تأكيد حجزك والتذكرة قيد الإصدار. رقم الحجز {{hg}}. سيظهر رقم التذكرة فور اكتمال الإصدار.',
      PAYMENT_FAILED: 'فشل الدفع أو تم إلغاؤه. يمكنك المحاولة مرة أخرى من بطاقة الدفع أعلاه.',
      ELSEWHERE: 'يتم تأكيد هذا الحجز في نافذة أخرى. سأوافيك بالمستجدات هنا.',
      CONFIRMED_ELSEWHERE: 'تم تأكيد حجزك في النافذة الأخرى. راجع التفاصيل الكاملة هناك.',
      STUCK: 'نقوم بتأكيد حجزك يدويًا. يرجى الاحتفاظ برقم الحجز {{hg}} كمرجع.',
      CONTACT_SUPPORT: 'تعذر إكمال تأكيد الحجز تلقائيًا. يرجى التواصل مع الدعم وذكر رقم الحجز {{hg}}.',
      TIMEOUT: 'لم نستلم نتيجة الدفع للحجز {{hg}}. يرجى التواصل مع الدعم قبل الدفع مرة أخرى.',
      START_FAILED: 'تعذر بدء عملية الدفع. يرجى المحاولة مرة أخرى أو اختيار وسيلة دفع أخرى.',
      OPEN_FAILED: 'لم أستطع فتح صفحة الدفع في تبويب جديد. يرجى السماح بالنوافذ المنبثقة لهذا الموقع ثم الضغط على «حاول مرة أخرى» في بطاقة الدفع.',
      PREPARING: 'فتحت تبويباً جديداً للدفع الآمن وأقوم الآن بتجهيز حجزك. يرجى إبقاء هذا التبويب مفتوحاً؛ ستظهر فيه صفحة الدفع خلال لحظات.',
      TAB_CLOSED: 'تم إغلاق تبويب الدفع قبل تحميل صفحة الدفع. اضغط «حاول مرة أخرى» في بطاقة الدفع عندما تكون مستعداً.',
      TAB_LOADING: 'جارٍ فتح صفحة الدفع الآمنة…',
      TAB_LOADING_HINT: 'يرجى إبقاء هذا التبويب مفتوحاً. سيتم توجيهك إلى بوابة الدفع خلال لحظات.',
      BTN_RETRY: 'حاول مرة أخرى',
      BTN_WAITING: 'في انتظار إتمام الدفع…',
      BTN_VERIFYING: 'جارٍ تأكيد الحجز…',
      BTN_DONE: 'تم الدفع',
    },
  },
};
