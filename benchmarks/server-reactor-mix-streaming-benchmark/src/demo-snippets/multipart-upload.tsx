function MultipartUploadContent() {
  const req = useRequest()
  if (!req.body) {
    req.body = {
      title: { fieldname: 'title', value: 'quarterly-report', isFile: false },
      attachment: { fieldname: 'attachment', filename: 'q4.csv', mimetype: 'text/csv', data: Buffer.from('id,total'), isFile: true },
    }
  }
  const multipart = useMultipart()
  const uploads = useValue([])

  const acceptUpload = useServerEventHandler(async (input) => {
    uploads.value = [{
      id: uploads.value.length + 1,
      title: String(input?.title || multipart.values.title || 'untitled'),
      fileCount: multipart.files.length,
      fieldCount: Object.keys(multipart.fields).length,
      filenames: multipart.files.map(file => file.filename || file.fieldname),
    }, ...uploads.value]
    return uploads.value[0]
  })

  const submitFromClient = useClientFunction(async function () {
    const result = await __deps.accept({
      title: document.querySelector('[data-upload-title]').value,
    })
    document.querySelector('[data-upload-result]').textContent =
      `${result.title}:${result.fileCount}:${result.filenames.join(',')}`
  }, { accept: acceptUpload })

  return (
    <Partial path="/report/advanced/multipart-upload">
      <input data-upload-title name="title" value={multipart.values.title || 'quarterly-report'} />
      <button type="button" onClick={submitFromClient}>Accept multipart body</button>
      <strong data-upload-result>idle</strong>
      <pre><code>{JSON.stringify({
        values: multipart.values,
        files: multipart.files.map(file => ({
          fieldname: file.fieldname,
          filename: file.filename,
          mimetype: file.mimetype,
        })),
      }, null, 2)}</code></pre>
      <DataGrid data={uploads.value} rowKey="id" queryKey="multipartUploads" />
    </Partial>
  )
}
