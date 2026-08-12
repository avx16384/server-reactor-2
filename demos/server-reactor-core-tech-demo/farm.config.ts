import tricks from 'farm-plugin-tricks'
import serverReactor from 'farm-plugin-server-reactor'

export default {
  plugins: [
    tricks({
      backend: 'js',
    }),
    serverReactor(),
  ],
}
