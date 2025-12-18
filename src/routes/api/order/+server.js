import nodemailer from 'nodemailer';
import { SMTP_USER, SMTP_PASS, MAIL_TO, MAIL_FROM_NAME } from '$env/static/private';

export async function POST({ request }) {
  try {
    const ct = request.headers.get('content-type') || '';
    let meta = {};
    let file = null;
    if (ct.includes('multipart/form-data')) {
      const form = await request.formData();
      const metaStr = form.get('meta');
      if (typeof metaStr === 'string') {
        try { meta = JSON.parse(metaStr); } catch { meta = {}; }
      }
      file = form.get('file');
    } else {
      meta = await request.json();
    }

    const {
      customerName,
      customerEmail,
      notes,
      modelName,
      dimensions,
      material,
      color,
      quantity,
      fillPercent,
      currency,
      pricePer,
      priceTotal,
      weightPer,
      weightTotal,
      volumeCm3
    } = meta || {};

    const subject = `New 3D print order: ${modelName || 'Model'}`;
    const lines = [
      `Customer: ${customerName || 'n/a'}`,
      `Email: ${customerEmail || 'n/a'}`,
      `Model: ${modelName || 'n/a'}`,
      `Dimensions (mm): W ${dimensions?.width ?? 'n/a'} × D ${dimensions?.depth ?? 'n/a'} × H ${dimensions?.height ?? 'n/a'}`,
      `Volume: ${volumeCm3 ?? 'n/a'} cm³`,
      `Material: ${material || 'n/a'}`,
      `Color: ${color || 'n/a'}`,
      `Fill: ${fillPercent ?? 'n/a'}%`,
      `Quantity: ${quantity ?? 'n/a'}`,
      `Weight (per/total): ${weightPer ?? 'n/a'} g / ${weightTotal ?? 'n/a'} g`,
      `Price (per/total): ${currency} ${pricePer ?? 'n/a'} / ${currency} ${priceTotal ?? 'n/a'}`,
      '',
      `Notes: ${notes || '-'}`
    ];

    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: { user: SMTP_USER, pass: SMTP_PASS }
    });

    const attachments = [];
    if (file && typeof file.arrayBuffer === 'function') {
      const arrayBuffer = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      attachments.push({
        filename: file.name || `${modelName || 'model'}.stl`,
        content: buffer,
        contentType: file.type || 'application/sla'
      });
    }

    const mail = {
      from: `${MAIL_FROM_NAME || '3D Print Orders'} <${SMTP_USER}>`,
      to: MAIL_TO || SMTP_USER,
      replyTo: customerEmail || undefined,
      subject,
      text: lines.join('\n'),
      html: `<pre style="font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace;">${lines.map((l) => l.replace(/</g, '&lt;')).join('\n')}</pre>`,
      attachments
    };

    await transporter.sendMail(mail);
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  } catch (err) {
    console.error('API /api/order error', err);
    return new Response(JSON.stringify({ ok: false, error: 'Failed to send email' }), { status: 500 });
  }
}

