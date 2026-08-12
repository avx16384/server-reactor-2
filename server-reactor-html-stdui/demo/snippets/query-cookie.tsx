const [view, setView] = useQueryValue('demoView', 'grid', { trigger: true })
const [density, setDensity] = useCookieValue('demoDensity', 'compact', { trigger: true })

<Button onClick={() => setView('list')}>Share in URL</Button>
<Button onClick={() => setDensity('comfortable')}>Store in Cookie</Button>
