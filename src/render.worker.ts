import { renderPicture, type Job } from './render'

// Big pictures take seconds. Here they cannot freeze the page.
addEventListener('message', async (e: MessageEvent<Job>) => {
  postMessage(await renderPicture(e.data).catch(() => null))
})
