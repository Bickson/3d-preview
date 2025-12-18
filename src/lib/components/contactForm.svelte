<script>
  export let lastFile;
  export let lastModelInfo;
  export let meshColor;
  export let material;
  export let qty;
  export let fillPercent;
  export let currency;
  export let estimatedPrice
  export let estimatedPriceTotal;
  export let estimatedGrams;
  export let estimatedGramsTotal;
  export let volumeCm3;
  export let disabled;

  let customerName = '';
  let customerEmail = '';
  let customerNotes = '';
  let isSending = false;
  let sendError = '';
  let sendSuccess = '';

  const sendOrder = async () => {
    sendError = '';
    sendSuccess = '';
    if (disabled) return;
    if (!lastFile) {
      sendError = 'Please select a model file first.';
      return;
    }
    if (!customerEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
      sendError = 'Please enter a valid email address.';
      return;
    }
    isSending = true;
    try {
      const meta = {
        customerName,
        customerEmail,
        notes: customerNotes,
        modelName: lastModelInfo.name,
        dimensions: lastModelInfo,
        material: material.name,
        color: meshColor,
        quantity: qty,
        fillPercent,
        currency: currency.code,
        pricePer: estimatedPrice,
        priceTotal: estimatedPriceTotal,
        weightPer: estimatedGrams,
        weightTotal: estimatedGramsTotal,
        volumeCm3
      };
      const form = new FormData();
      form.append('meta', JSON.stringify(meta));
      form.append('file', lastFile, lastFile.name);
      const res = await fetch('/api/order', { method: 'POST', body: form });
      if (!res.ok) throw new Error('Request failed');
      const data = await res.json();
      if (!data.ok) throw new Error('Send failed');
      sendSuccess = 'Order sent! We will get back to you shortly.';
    } catch (e) {
      console.error('sendOrder', e);
      sendError = 'Could not send order. Please try again.';
    } finally {
      isSending = false;
    }
  };
</script>

<h2>Send order</h2>
<div class="row">
  <label for="cust-name">Your name</label>
  <input id="cust-name" type="text" bind:value={customerName} placeholder="Jane Doe" />
</div>
<div class="row">
  <label for="cust-email">Your email</label>
  <input id="cust-email" type="email" bind:value={customerEmail} placeholder="you@example.com" />
</div>
<div class="row">
  <label for="cust-notes">Notes</label>
  <input id="cust-notes" type="text" bind:value={customerNotes} placeholder="Color, deadline, etc." />
</div>
<button class="btn" on:click={sendOrder} disabled={isSending || disabled}>
  {#if isSending}Sending…{/if}
  {#if !isSending}Send order{/if}
</button>
{#if sendError}<p class="error" role="alert">{sendError}</p>{/if}
{#if sendSuccess}<p class="success" role="status">{sendSuccess}</p>{/if}

<style>
  input {
    color: white;
    margin-top: 8px;
    margin-bottom: 12px;
    width: 90%;
    padding: 8px;
    border: 1px solid #1e293b;
    border-radius: 6px;
    background-color: rgba(255, 255, 255, 0.05);
  }

  input::placeholder {
    color: rgba(255, 255, 255, 0.4);
  }

  .btn {
    padding: 0.75rem 1rem;
    border-radius: 8px;
    border: 1px solid #334155;
    background: #0f172a;
    color: #f8fafc;
    cursor: pointer;
    transition: border-color 0.2s ease, background 0.2s ease;
    font-weight: 600;
    width: fit-content;
  }

  button:hover {
    border-color: #38bdf8;
    background: #1e293b;
  }

  .error {
    color: #f87171;
    font-size: 0.9rem;
  }
  .success {
    color: #34d399;
    font-size: 0.9rem;
  }

</style>