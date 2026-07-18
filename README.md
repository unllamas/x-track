# X / Tract

Descargador web de videos públicos de X. La aplicación usa HTML y JavaScript en el cliente y un servidor HTTP de Node.js para resolver y transmitir los videos.

## Desarrollo local

Requisitos:

- Node.js 22 o superior.
- pnpm 8 o superior.

Iniciar el servidor:

```bash
pnpm start
```

La aplicación queda disponible en `http://localhost:3000`.

## Vercel Web Analytics

La integración está incluida directamente en `index.html` mediante el script oficial para proyectos HTML sin framework. No es necesario instalar `@vercel/analytics`; ese paquete se utiliza cuando hay un bundler o un framework como Next.js, React o Vue.

Analytics registra automáticamente visitas y páginas vistas. El formulario no coloca el enlace de X en la URL del navegador, por lo que ese valor no forma parte del evento de página vista.

### Activación en Vercel

1. Abrir el proyecto en el dashboard de Vercel.
2. Entrar en **Analytics**.
3. Presionar **Enable** para activar Web Analytics.
4. Crear un nuevo deployment de producción después de activarlo.
5. Visitar el sitio publicado con un bloqueador de contenido desactivado.

La ruta `/_vercel/insights/*` sólo existe en deployments de Vercel con Web Analytics habilitado. Por eso es normal que `/_vercel/insights/script.js` devuelva `404` durante el desarrollo local.

### Verificación

En el sitio de producción, abrir las herramientas del navegador y revisar **Network**:

- `/_vercel/insights/script.js` debe responder correctamente.
- Después de cargar la página debe aparecer una solicitud de vista bajo `/_vercel/insights/` o la ruta de intake asignada por Vercel.
- La visita debería aparecer en **Vercel → Project → Analytics**. Algunos bloqueadores de contenido impiden enviar el evento.

Si el script responde `404` en producción:

1. Confirmar que Web Analytics esté habilitado para el proyecto correcto.
2. Volver a desplegar después de habilitarlo.
3. Confirmar que el deployment esté promovido a **Production**.

### Privacidad

Vercel Web Analytics no utiliza cookies y almacena datos anonimizados. Si se agregan eventos personalizados en el futuro, no se deben enviar URLs de posts, nombres de usuario, tokens de descarga ni otros datos personales.

Los eventos personalizados de Vercel están disponibles únicamente en los planes Pro y Enterprise, por lo que esta integración inicial se limita a visitas y páginas vistas.

## Publicación en Vercel

El servidor ya escucha el puerto indicado por `process.env.PORT`, como requiere Vercel. Al importar el repositorio:

1. Seleccionar **Other** como framework si Vercel no lo detecta automáticamente.
2. No configurar directorio de salida: la aplicación es servida por `server.js`.
3. Crear primero un Preview Deployment y comprobar:
   - carga de la página principal;
   - búsqueda de un post público;
   - reproducción de la vista previa;
   - descarga de cada calidad;
   - carga del script de Analytics.
4. Promover el deployment validado a producción.

También se puede publicar desde la raíz del proyecto con Vercel CLI:

```bash
vercel
vercel --prod
```

No se requieren variables de entorno para la configuración actual.
