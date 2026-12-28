# the one-side theorem

The one-side theorem: `$imp not ph ph` implies `$ph`.
The name of the theorem is invented by myself.

Although this is intrinsically true,
we have too few theorems to derive this.
Hence we derive the *id-variant* of this theorem.
You may have noticed that the *i-variant* is usually
easier to be proved than the normal ones,
but why we prove the *d-variant* here?

It turns out that this theorem is used as a lemma to prove
the normal one-side theorem.
Interesting, isn't it?
However, the theorem is still hard, so here are some hints:

<details>
<summary>1.</summary>
One of the explosion theorems is used.
</details>

<details>
<summary>2.</summary>

The last step is `@ant-dup.i`.

</details>

<details>
<summary>3.</summary>

`@con4.id` is used 

</details>

Good luck!

```mmv3
theorem oneside2.id() {
  imp ph imp not ps ps,
} = imp ph ps: by {
  0: explo2[ph: ps, ps: not ph];
  1: a2.i @0;
  2: syl !0 @1;
  3: con4.id @2;
  qed: ant-dup.i @3;
}
```