# PoderNet · Test de velocidad de internet

Mide la velocidad real de tu conexión y te dice su "nivel de poder", del caracol a la velocidad de la luz.

**Web:** https://podernet.netlify.app

## Qué mide

- **Ping y jitter**: 14 peticiones al servidor de Cloudflare más cercano. Se descuenta el tiempo que tarda el propio servidor y se usa la mediana.
- **Bajada**: descargas cada vez más grandes durante unos 8 segundos, con la velocidad en directo en la esfera.
- **Subida**: envíos cada vez más grandes, con el progreso en directo.
- El servidor que se ha usado (por ejemplo, Madrid o Barcelona).

## Qué más tiene

- Nivel de poder según la bajada: Caracol, Bicicleta, Moto, Tren bala, Cohete o Velocidad luz.
- Qué puedes hacer con tu conexión: series en 4K, videollamadas, jugar online o subir vídeos.
- Historial de las últimas pruebas, con gráfica y récord. Se guarda solo en el navegador.
- Cambio de unidades entre Mbps y MB/s, botón para cancelar y resultado para compartir.

Las mediciones usan los servidores públicos de [speed.cloudflare.com](https://speed.cloudflare.com), que admiten peticiones desde cualquier web. Una prueba gasta entre 50 y 150 MB.

## Ejecutar en local

Usa módulos de JavaScript, así que necesita un servidor estático:

```bash
npx serve .
```

## Versión original

La primera versión, GokuPower, está en `version-original/`.

---

Diseñado y programado por [Manu Moraira](https://manuportfoliobeta.netlify.app/).
