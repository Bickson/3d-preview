<script lang="ts">
  export let oversizeReason;
  export let lastModelInfo;

  const contactNow = () => {
    const subject = encodeURIComponent('3D print request - oversized model');
    const body = encodeURIComponent(
      `Hi,\n\nMy model appears to exceed 30 cm limits.\nModel: ${lastModelInfo.name}\nDimensions (mm): W ${lastModelInfo.width} × D ${lastModelInfo.depth} × H ${lastModelInfo.height}\n\nPlease advise.\n`
    );
    window.location.href = `mailto:address@dmail.com?subject=${subject}&body=${body}`;
  };
</script>

<div class="warning">
  <h2>Model too large</h2>
  <p>{oversizeReason}</p>
  <button class="btn" on:click={contactNow}>Contact us</button>
</div>

<style>
   .warning {
    background: rgba(120, 53, 15, 0.2);
    border: 1px solid #b45309;
    color: #fde68a;
    border-radius: 0.75rem;
    padding: 1rem;
  }

  .warning h2 {
    margin: 0 0 0.5rem;
    font-size: 1.1rem;
    color: #f59e0b;
  }
</style>