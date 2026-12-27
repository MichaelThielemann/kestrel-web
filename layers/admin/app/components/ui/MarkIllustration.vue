<template>
  <svg class="ui-art" viewBox="9.5 18 192 192" aria-hidden="true" focusable="false">
    <g transform="rotate(-42 120 124)">
      <path d="M120.0,114.0 L160.0,192.4 A88.0,88.0 0 0 1 80.0,192.4 Z" class="ui-art__a" />
      <path
        d="M148.0,168.9 L153.2,179.1 A73.0,73.0 0 0 1 86.8,179.1 L92.0,168.9 A61.6,61.6 0 0 0 148.0,168.9 Z"
        class="ui-art__b"
      />
      <path d="M128.8,144.4 L144.8,199.5" class="ui-art__line-c" stroke-width="1.5" stroke-linecap="round" />
      <path d="M123.0,145.5 L128.4,202.6" class="ui-art__line-c" stroke-width="1.5" stroke-linecap="round" />
      <path d="M117.0,145.5 L111.6,202.6" class="ui-art__line-c" stroke-width="1.5" stroke-linecap="round" />
      <path d="M111.2,144.4 L95.2,199.5" class="ui-art__line-c" stroke-width="1.5" stroke-linecap="round" />
      <path d="M130.0,90.0 C150.0,73.0 198.0,68.0 237.0,98.0 C208.0,93.0 170.0,108.0 131.0,118.0 Z" class="ui-art__a" />
      <path d="M190.7,77.7 C206.1,80.3 222.2,86.6 237.0,98.0 C226.0,96.1 213.7,97.1 200.5,99.6 Z" class="ui-art__b" />
      <path d="M110.0,90.0 C90.0,73.0 42.0,68.0 3.0,98.0 C32.0,93.0 70.0,108.0 109.0,118.0 Z" class="ui-art__a" />
      <path d="M49.3,77.7 C33.9,80.3 17.8,86.6 3.0,98.0 C14.0,96.1 26.3,97.1 39.5,99.6 Z" class="ui-art__b" />
      <path
        d="M120,75 C130,77 135,90 134,102 C133,116 128,130 124,140 L116,140 C112,130 107,116 106,102 C105,90 110,77 120,75 Z"
        class="ui-art__a"
      />
      <path d="M113,88 q1.1,2.4 0,5" class="ui-art__line-b" stroke-width="1.8" stroke-linecap="round" fill="none" />
      <path d="M121,86 q1.1,2.4 0,5" class="ui-art__line-b" stroke-width="1.8" stroke-linecap="round" fill="none" />
      <path d="M128,89 q1.1,2.4 0,5" class="ui-art__line-b" stroke-width="1.8" stroke-linecap="round" fill="none" />
      <path d="M111,100 q1.1,2.4 0,5" class="ui-art__line-b" stroke-width="1.8" stroke-linecap="round" fill="none" />
      <path d="M119,99 q1.1,2.4 0,5" class="ui-art__line-b" stroke-width="1.8" stroke-linecap="round" fill="none" />
      <path d="M127,101 q1.1,2.4 0,5" class="ui-art__line-b" stroke-width="1.8" stroke-linecap="round" fill="none" />
      <path d="M114,112 q1.1,2.4 0,5" class="ui-art__line-b" stroke-width="1.8" stroke-linecap="round" fill="none" />
      <path d="M122,112 q1.1,2.4 0,5" class="ui-art__line-b" stroke-width="1.8" stroke-linecap="round" fill="none" />
      <path d="M118,124 q1.1,2.4 0,5" class="ui-art__line-b" stroke-width="1.8" stroke-linecap="round" fill="none" />
      <g transform="translate(120 65) rotate(24) scale(0.0867) translate(-223 -173)">
        <path
          d="M63,184 C52,120 96,30 206,22 C300,15 386,80 386,170 C386,255 322,326 226,326 C162,326 112,300 96,262 C88,244 72,222 63,184 Z"
          class="ui-art__a ui-art__line-c"
          stroke-width="17.3"
        />
        <path
          d="M150,222 C156,211 174,211 180,222 C186,258 182,292 168,316 C152,290 144,254 150,222 Z"
          class="ui-art__b"
        />
        <path d="M294,132 C310,166 308,214 286,250 C274,220 276,170 294,132 Z" class="ui-art__b" />
        <circle cx="192" cy="170" r="30" class="ui-art__b" />
        <circle cx="181" cy="159" r="7" class="ui-art__gap" />
        <path
          d="M112,158 C140,126 196,116 242,138"
          class="ui-art__line-b"
          stroke-width="13"
          fill="none"
          stroke-linecap="round"
        />
        <path d="M127,236 C108,251 86,261 64,266 C66,278 80,281 96,275 C110,269 121,257 128,242 Z" class="ui-art__c" />
        <path
          d="M63,184 C52,198 40,226 38,254 C36,274 41,290 50,303 C53,292 55,278 63,265 C84,260 108,250 127,235 Z"
          class="ui-art__b"
        />
        <path
          d="M62,266 C84,260 108,250 127,235.5"
          class="ui-art__line-c"
          stroke-width="7.8"
          fill="none"
          stroke-linecap="round"
        />
        <path d="M66,187 C57,198 51,212 49,224 C74,229 102,233 123,233 Z" class="ui-art__c" />
        <circle cx="78" cy="212" r="5.5" class="ui-art__gap" />
      </g>
    </g>
  </svg>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-art {
    --ui-art-a: color-mix(in srgb, var(--k-accent) 7%, var(--k-bg-canvas));
    --ui-art-b: color-mix(in srgb, var(--k-accent) 28%, var(--k-bg-canvas));
    --ui-art-c: color-mix(in srgb, var(--k-accent) 15%, var(--k-bg-canvas));
    --ui-art-gap: var(--k-bg-canvas);
    display: block;
    flex: none;
    inline-size: 100%;
    block-size: auto;
    aspect-ratio: 1;

    .ui-art__a {
      fill: var(--ui-art-a);
    }
    .ui-art__b {
      fill: var(--ui-art-b);
    }
    .ui-art__c {
      fill: var(--ui-art-c);
    }
    .ui-art__gap {
      fill: var(--ui-art-gap);
    }
    .ui-art__line-b {
      stroke: var(--ui-art-b);
    }
    .ui-art__line-c {
      stroke: var(--ui-art-gap);
    }
  }
}
</style>
