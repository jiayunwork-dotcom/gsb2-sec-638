<script>
  import Finish from './Finish.svelte';
  let start = '08:00';
  let minutes = 270;
</script>
<main>
  <h1 class="label title">Kiln clock</h1>
  <label>Start <input type="time" bind:value={start}></label>
  <label>Minutes <input type="number" min="0" bind:value={minutes}></label>
  <Finish {start} {minutes} />
</main>
<style>
  .label { font-size: 20px; font-weight: 600; }
  main { margin: 3rem auto; max-width: 32rem; }
  @media (min-width: 640px) {
    .title { font-size: 2rem; }
  }
</style>
