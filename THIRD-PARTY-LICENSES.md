# Third-Party Licenses

RFDeck is distributed under the [Meros Non-Commercial Public License](LICENSE.md)
(MNCPL). **MNCPL §8 makes this file authoritative for third-party components:**
the components listed here remain under their own licenses, and nothing in the
MNCPL imposes additional restrictions on them.

Almost every dependency is permissive (MIT, ISC, BSD, Apache-2.0, BlueOak and
the like). Two are not, and neither is linked into RFDeck's own code:

- **FFmpeg, through `ffmpeg-static` (GPL-3.0-or-later).** The desktop app ships
  an FFmpeg executable and runs it as a separate program to capture audio. It
  is never linked into RFDeck. FFmpeg's license text ships beside the
  executable (`ffmpeg.exe.LICENSE` on Windows). Anyone distributing the
  desktop app must also make FFmpeg's corresponding source available, as the
  GPL requires.
- **`web-push` (MPL-2.0).** Used unmodified by the server to send browser
  notifications. MPL-2.0 is file-level copyleft: it covers changes to that
  package's own files, not RFDeck's.

The fonts (Geist, Inter, JetBrains Mono) are under the SIL Open Font License
1.1. The meros-client helper is MIT, and every crate in it is permissive.

Generated for the dependency set at the time of writing (2026-12-03). Verify
before each release with:

```bash
pnpm licenses list --prod
```

and, for the meros-client helper at the commit pinned in
`apps/server/package.json`:

```bash
cargo metadata --format-version 1 --features cli
```

---

## In the server, the web interface and the desktop app (npm)

### MIT

- @derhuerst/http-basic 8.2.4
- @fastify/accept-negotiator 2.1.0
- @fastify/ajv-compiler 4.0.5
- @fastify/cors 11.2.0
- @fastify/error 4.2.0
- @fastify/fast-json-stringify-compiler 5.0.3
- @fastify/forwarded 3.0.1
- @fastify/merge-json-schemas 0.2.1
- @fastify/proxy-addr 5.1.0
- @fastify/send 4.1.1
- @fastify/static 10.1.3
- @leichtgewicht/ip-codec 2.0.5
- @lukeed/ms 2.0.2
- @noble/hashes 1.8.0
- @peculiar/asn1-cms 2.10.0
- @peculiar/asn1-csr 2.10.0
- @peculiar/asn1-ecc 2.10.0
- @peculiar/asn1-pfx 2.10.0
- @peculiar/asn1-pkcs8 2.10.0
- @peculiar/asn1-pkcs9 2.10.0
- @peculiar/asn1-rsa 2.10.0
- @peculiar/asn1-schema 2.10.0
- @peculiar/asn1-x509 2.10.0
- @peculiar/asn1-x509-attr 2.10.0
- @peculiar/utils 2.0.3
- @peculiar/x509 1.14.3
- @pinojs/redact 0.4.0
- @radix-ui/primitive 1.1.3
- @radix-ui/react-collection 1.1.7
- @radix-ui/react-compose-refs 1.1.2
- @radix-ui/react-context 1.1.2
- @radix-ui/react-dialog 1.1.15
- @radix-ui/react-direction 1.1.1
- @radix-ui/react-dismissable-layer 1.1.11
- @radix-ui/react-focus-guards 1.1.3
- @radix-ui/react-focus-scope 1.1.7
- @radix-ui/react-id 1.1.1
- @radix-ui/react-portal 1.1.9
- @radix-ui/react-presence 1.1.5
- @radix-ui/react-primitive 2.1.3
- @radix-ui/react-roving-focus 1.1.11
- @radix-ui/react-slot 1.2.3, 1.2.4
- @radix-ui/react-tabs 1.1.13
- @radix-ui/react-use-callback-ref 1.1.1
- @radix-ui/react-use-controllable-state 1.2.2
- @radix-ui/react-use-effect-event 0.0.2
- @radix-ui/react-use-escape-keydown 1.1.1
- @radix-ui/react-use-layout-effect 1.1.1
- @remix-run/router 1.23.3
- @socket.io/component-emitter 3.1.2
- @types/cors 2.8.19
- @types/node 10.17.60, 22.19.19
- @types/prop-types 15.7.15
- @types/react 18.3.30
- @types/react-dom 18.3.7
- @types/ws 8.18.1
- abstract-logging 2.0.1
- accepts 1.3.8
- agent-base 6.0.2, 7.1.4
- ajv 8.20.0
- ajv-formats 3.0.1
- aria-hidden 1.2.6
- asn1.js 5.4.1
- asynckit 0.4.0
- atomic-sleep 1.0.0
- avvio 9.2.0
- axios 1.17.0
- balanced-match 4.0.4
- base64id 2.0.0
- bn.js 4.12.5
- bonjour-service 1.4.0
- brace-expansion 5.0.6
- buffer-from 1.1.2
- call-bind-apply-helpers 1.0.2
- clsx 2.1.1
- combined-stream 1.0.8
- concat-stream 2.0.0
- content-disposition 2.0.1
- cookie 0.7.2, 1.1.1
- cors 2.8.6
- csstype 3.2.3
- debug 4.4.3
- delayed-stream 1.0.0
- depd 2.0.0
- dequal 2.0.3
- detect-node-es 1.1.0
- dns-packet 5.6.1
- domexception 4.0.0
- dunder-proto 1.0.1
- engine.io 6.6.8
- engine.io-client 6.6.5
- engine.io-parser 5.2.3
- env-paths 2.2.1
- es-define-property 1.0.1
- es-errors 1.3.0
- es-object-atoms 1.1.2
- es-set-tostringtag 2.1.0
- escape-html 1.0.3
- fast-decode-uri-component 1.0.1
- fast-deep-equal 3.1.3
- fast-json-stringify 6.4.0
- fast-querystring 1.1.2
- fastify 5.8.5
- fastify-plugin 5.1.0, 6.0.0
- find-my-way 9.6.0
- follow-redirects 1.16.0
- form-data 4.0.5
- function-bind 1.1.2
- get-intrinsic 1.3.0
- get-nonce 1.0.1
- get-proto 1.0.1
- gopd 1.2.0
- has-symbols 1.1.0
- has-tostringtag 1.0.2
- hasown 2.0.4
- http-errors 2.0.1
- http-response-object 3.0.2
- http_ece 1.2.0
- https-proxy-agent 5.0.1, 7.0.6
- ipaddr.js 2.4.0
- json-schema-ref-resolver 3.0.0
- json-schema-traverse 1.0.0
- jwa 2.0.1
- jws 4.0.1
- math-intrinsics 1.1.0
- mime 3.0.0
- mime-db 1.52.0
- mime-types 2.1.35
- minimist 1.2.8
- ms 2.1.3
- multicast-dns 7.2.5
- negotiator 0.6.3
- object-assign 4.1.1
- on-exit-leak-free 2.1.2
- pino 10.3.1
- pino-abstract-transport 3.0.0
- pino-std-serializers 7.1.0
- process-warning 4.0.1, 5.0.0
- progress 2.0.3
- proxy-from-env 2.1.0
- pvtsutils 1.3.6
- pvutils 1.2.0
- quick-format-unescaped 4.0.4
- react 19.2.7
- react-dom 19.2.7
- react-remove-scroll 2.7.2
- react-remove-scroll-bar 2.3.8
- react-router 6.30.4
- react-router-dom 6.30.4
- react-style-singleton 2.2.3
- readable-stream 3.6.2
- real-require 0.2.0, 1.0.0
- require-from-string 2.0.2
- ret 0.5.0
- reusify 1.1.0
- rfdc 1.4.1
- safe-buffer 5.2.1
- safe-regex2 5.1.1
- safe-stable-stringify 2.5.0
- safer-buffer 2.1.2
- scheduler 0.27.0
- selfsigned 5.5.0
- set-cookie-parser 2.7.2
- socket.io 4.8.3
- socket.io-adapter 2.5.7
- socket.io-client 4.8.3
- socket.io-parser 4.2.6
- sonic-boom 4.2.1
- statuses 2.0.2
- string_decoder 1.3.0
- tailwind-merge 3.6.0
- thread-stream 4.2.0
- thunky 1.1.0
- toad-cache 3.7.1
- toidentifier 1.0.1
- tsyringe 4.10.0
- typedarray 0.0.6
- undici-types 6.21.0
- use-callback-ref 1.3.3
- use-sidecar 1.1.3
- use-sync-external-store 1.6.0
- util-deprecate 1.0.2
- vary 1.1.2
- ws 8.20.1
- xmlhttprequest-ssl 2.1.2
- zustand 4.5.7

### Apache-2.0

- @prisma/client 5.22.0
- @prisma/debug 5.22.0
- @prisma/engines 5.22.0
- @prisma/engines-version 5.22.0-44.605197351a3c8bdd595af2d2a9bc3025bca48ea2
- @prisma/fetch-engine 5.22.0
- @prisma/get-platform 5.22.0
- caseless 0.12.0
- ecdsa-sig-formatter 1.0.11
- prisma 5.22.0
- reflect-metadata 0.2.2

### BSD-3-Clause

- asn1js 3.0.10
- buffer-equal-constant-time 1.0.1
- bytestreamjs 2.0.1
- fast-uri 3.1.2
- light-my-request 6.6.0
- pkijs 3.4.1
- secure-json-parse 4.1.0

### ISC

- fastq 1.20.1
- inherits 2.0.4
- lucide-react 0.300.0
- minimalistic-assert 1.0.1
- semver 7.8.1
- setprototypeof 1.2.0
- split2 4.2.0

### BlueOak-1.0.0

- glob 13.0.6
- lru-cache 11.5.2
- minimatch 10.2.5
- minipass 7.1.3
- path-scurry 2.0.2

### OFL-1.1

- @fontsource/geist 5.3.0
- @fontsource/inter 5.3.0
- @fontsource/jetbrains-mono 5.3.0

### BSD-2-Clause

- @roamhq/wrtc 0.10.0
- @roamhq/wrtc-win32-x64 0.10.0
- webidl-conversions 7.0.0

### GPL-3.0-or-later

- ffmpeg-static 5.3.0

### BSD

- parse-cache-control 1.0.1

### 0BSD

- tslib 1.14.1, 2.8.1

### MPL-2.0

- web-push 3.6.7

## In the meros-client helper (Rust, shipped as a separate program)

### MIT OR Apache-2.0

- aead 0.5.2
- aes 0.9.3
- apple-native-keyring-store 1.0.2
- async-broadcast 0.7.2
- async-recursion 1.2.0
- async-trait 0.1.92
- base64 0.22.1
- base64 0.23.1
- bitflags 2.13.2
- block-buffer 0.10.4
- block-buffer 0.12.1
- block-padding 0.4.2
- bumpalo 3.20.3
- cbc 0.2.1
- cc 1.10.0
- cfg-if 1.0.5
- chacha20 0.10.2
- cipher 0.4.4
- cipher 0.5.2
- core-foundation 0.10.1
- core-foundation-sys 0.8.7
- cpubits 0.1.1
- cpufeatures 0.2.17
- cpufeatures 0.3.1
- crossbeam-utils 0.8.23
- crypto-common 0.1.7
- crypto-common 0.2.2
- digest 0.10.7
- digest 0.11.3
- displaydoc 0.2.7
- enumflags2 0.7.12
- enumflags2_derive 0.7.12
- errno 0.3.14
- find-msvc-tools 0.1.15
- form_urlencoded 1.2.2
- futures-channel 0.3.34
- futures-core 0.3.34
- futures-io 0.3.34
- futures-macro 0.3.34
- futures-task 0.3.34
- futures-util 0.3.34
- getrandom 0.2.17
- getrandom 0.3.4
- getrandom 0.4.3
- hashbrown 0.17.1
- hermit-abi 0.5.3
- hex 0.4.3
- hkdf 0.13.0
- hmac 0.13.0
- http 1.5.0
- httparse 1.10.1
- hybrid-array 0.4.15
- idna 1.1.0
- inout 0.1.4
- inout 0.2.5
- ipnet 2.12.2
- itoa 1.0.18
- js-sys 0.3.106
- keyring 4.2.0
- keyring-core 1.0.1
- libc 0.2.191
- log 0.4.34
- num 0.4.3
- num-bigint 0.4.8
- num-complex 0.4.6
- num-integer 0.1.47
- num-iter 0.1.46
- num-rational 0.4.2
- num-traits 0.2.19
- once_cell 1.21.4
- opaque-debug 0.3.1
- ordered-stream 0.2.0
- percent-encoding 2.3.2
- piper 0.2.5
- ppv-lite86 0.2.21
- proc-macro-crate 3.5.0
- proc-macro2 1.0.107
- quinn 0.11.12
- quinn-proto 0.11.19
- quinn-udp 0.5.16
- quote 1.0.47
- rand 0.10.3
- rand 0.9.5
- rand_chacha 0.9.0
- rand_core 0.10.1
- rand_core 0.6.4
- rand_core 0.9.5
- rand_pcg 0.10.2
- regex 1.13.1
- regex-automata 0.4.18
- regex-syntax 0.8.11
- reqwest 0.12.28
- rustc_version 0.4.1
- rustls-pki-types 1.15.1
- rustversion 1.0.23
- secret-service 5.2.0
- security-framework 3.7.0
- security-framework-sys 2.17.0
- semver 1.0.28
- serde 1.0.229
- serde_core 1.0.229
- serde_derive 1.0.229
- serde_json 1.0.154
- serde_repr 0.1.21
- sha2 0.10.9
- sha2 0.11.1
- shlex 2.0.1
- signal-hook-registry 1.4.8
- smallvec 1.16.4
- socket2 0.6.5
- stable_deref_trait 1.2.1
- syn 2.0.119
- syn 3.0.9
- tempfile 3.27.0
- thiserror 2.0.21
- thiserror-impl 2.0.21
- tokio-rustls 0.26.6
- toml_datetime 1.1.2+spec-1.1.0
- toml_edit 0.25.17+spec-1.1.0
- toml_parser 1.1.5+spec-1.1.0
- typenum 1.20.1
- universal-hash 0.5.1
- url 2.5.8
- wasm-bindgen 0.2.129
- wasm-bindgen-futures 0.4.79
- wasm-bindgen-macro 0.2.129
- wasm-bindgen-macro-support 0.2.129
- wasm-bindgen-shared 0.2.129
- web-sys 0.3.106
- web-time 1.1.0
- windows-link 0.2.1
- windows-native-keyring-store 1.1.0
- windows-sys 0.52.0
- windows-sys 0.61.2
- windows-targets 0.52.6
- windows_aarch64_gnullvm 0.52.6
- windows_aarch64_msvc 0.52.6
- windows_i686_gnu 0.52.6
- windows_i686_gnullvm 0.52.6
- windows_i686_msvc 0.52.6
- windows_x86_64_gnu 0.52.6
- windows_x86_64_gnullvm 0.52.6
- windows_x86_64_msvc 0.52.6
- zbus-secret-service-keyring-store 1.0.1

### Apache-2.0 OR MIT

- async-channel 2.5.0
- async-executor 1.14.0
- async-io 2.6.0
- async-lock 3.4.2
- async-process 2.5.0
- async-signal 0.2.14
- async-task 4.7.1
- atomic-waker 1.1.2
- autocfg 1.5.1
- base64ct 1.8.3
- blocking 1.7.0
- chacha20 0.9.1
- chacha20poly1305 0.10.1
- cmov 0.5.4
- concurrent-queue 2.5.0
- const-oid 0.10.2
- const-oid 0.9.6
- ctutils 0.4.7
- der 0.7.10
- ed25519 2.2.3
- equivalent 1.0.3
- event-listener 5.4.2
- event-listener-strategy 0.5.4
- fastrand 2.5.0
- futures-lite 2.6.1
- idna_adapter 1.2.2
- indexmap 2.14.2
- parking 2.2.1
- pin-project-lite 0.2.17
- pkcs8 0.10.2
- polling 3.11.0
- poly1305 0.8.0
- rustc-hash 2.1.3
- signature 2.2.0
- spki 0.7.3
- utf8_iter 1.0.4
- uuid 1.29.0
- zeroize 1.9.1

### MIT

- bytes 1.12.1
- cfg_aliases 0.2.2
- endi 1.1.1
- generic-array 0.14.7
- http-body 1.1.0
- http-body-util 0.1.5
- hyper 1.12.0
- hyper-util 0.1.21
- memoffset 0.9.1
- mio 1.2.4
- slab 0.4.12
- synstructure 0.14.0
- tokio 1.54.1
- tokio-macros 2.7.2
- tower 0.5.3
- tower-http 0.6.11
- tower-layer 0.3.3
- tower-service 0.3.3
- tracing 0.1.44
- tracing-attributes 0.1.31
- tracing-core 0.1.36
- try-lock 0.2.5
- uds_windows 1.2.1
- want 0.3.2
- winnow 1.0.4
- zbus 5.19.0
- zbus_macros 5.19.0
- zbus_names 4.3.5
- zcheapstr 1.2.0
- zmij 1.0.23
- zvariant 5.15.1
- zvariant_derive 5.15.1
- zvariant_utils 4.2.0

### Unicode-3.0

- icu_collections 2.4.0
- icu_locale_core 2.4.0
- icu_normalizer 2.4.0
- icu_normalizer_data 2.4.0
- icu_properties 2.4.0
- icu_properties_data 2.4.0
- icu_provider 2.4.0
- litemap 0.8.3
- potential_utf 0.1.6
- tinystr 0.8.5
- writeable 0.6.4
- yoke 0.8.4
- yoke-derive 0.8.4
- zerofrom 0.1.8
- zerofrom-derive 0.1.8
- zerotrie 0.2.5
- zerovec 0.11.9
- zerovec-derive 0.11.7

### Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT

- linux-raw-sys 0.12.1
- rustix 1.1.6
- wasi 0.11.1+wasi-snapshot-preview1
- wasip2 1.0.4+wasi-0.2.12
- wit-bindgen 0.57.1

### Unlicense OR MIT

- aho-corasick 1.1.5
- byteorder 1.5.0
- memchr 2.8.3

### BSD-3-Clause

- curve25519-dalek 4.1.3
- ed25519-dalek 2.2.0
- subtle 2.6.1

### MIT/Apache-2.0

- curve25519-dalek-derive 0.1.1
- serde_urlencoded 0.7.1
- version_check 0.9.5

### Apache-2.0 OR ISC OR MIT

- hyper-rustls 0.27.10
- rustls 0.23.46

### MIT OR Apache-2.0 OR LGPL-2.1-or-later

- r-efi 5.3.0
- r-efi 6.0.0

### ISC

- rustls-webpki 0.103.16
- untrusted 0.9.0

### BSD-2-Clause OR Apache-2.0 OR MIT

- zerocopy 0.8.63
- zerocopy-derive 0.8.63

### MIT OR Apache-2.0 OR BSD-1-Clause

- fiat-crypto 0.2.9

### MIT OR Apache-2.0 OR Zlib

- lru-slab 0.1.3

### Apache-2.0 AND ISC

- ring 0.17.14

### Apache-2.0 OR BSL-1.0

- ryu 1.0.23

### Apache-2.0

- sync_wrapper 1.0.2

### Zlib OR Apache-2.0 OR MIT

- tinyvec 1.13.3

### (MIT OR Apache-2.0) AND Unicode-3.0

- unicode-ident 1.0.27

### CDLA-Permissive-2.0

- webpki-roots 1.0.11

