<script>
  import { finish } from './clock.js';
  export let start;
  export let minutes;
</script>
<output class="label result">Ready at {finish(start, minutes)}</output>
<style>
  .label { display: block; margin-top: 2rem; font-size: 1.5rem; font-weight: 700; }
  @media (max-width: 480px) {
    .result { font-size: 18px; }
  }
</style>
