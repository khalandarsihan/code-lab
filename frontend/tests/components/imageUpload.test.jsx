import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../../src/i18n/index.js'
import ImageUpload from '../../src/institutes/ImageUpload.jsx'

const png = (name = 'sign.png', size = 10, type = 'image/png') => {
  const file = new File(['x'.repeat(size)], name, { type })
  return file
}

describe('ImageUpload', () => {
  beforeEach(async () => i18n.changeLanguage('en'))

  it('sends a chosen PNG at once as base64 and shows the new picture', async () => {
    const onUpload = vi.fn().mockResolvedValue({ url: '/files/new.png' })
    const user = userEvent.setup()
    render(<ImageUpload label="Signature" testId="sig" url="" onUpload={onUpload} onRemove={vi.fn()} />)
    expect(screen.getByText('No image yet')).toBeInTheDocument()
    await user.upload(screen.getByTestId('sig-input'), png())
    await waitFor(() => expect(onUpload).toHaveBeenCalledWith(btoa('x'.repeat(10))))
    expect(await screen.findByAltText('Signature')).toHaveAttribute('src', '/files/new.png')
  })

  it('refuses a file that is not a PNG or is over 1 MB without calling the server', async () => {
    const onUpload = vi.fn()
    const user = userEvent.setup({ applyAccept: false })
    render(<ImageUpload label="Signature" testId="sig" url="" onUpload={onUpload} onRemove={vi.fn()} />)
    await user.upload(screen.getByTestId('sig-input'), png('a.jpg', 10, 'image/jpeg'))
    expect(await screen.findByText('Use a PNG image.')).toBeInTheDocument()
    await user.upload(screen.getByTestId('sig-input'), png('big.png', 1024 * 1024 + 1))
    expect(await screen.findByText('The image is too large (at most 1 MB).')).toBeInTheDocument()
    expect(onUpload).not.toHaveBeenCalled()
  })

  it('shows the server refusal and can remove the current picture', async () => {
    const onRemove = vi.fn().mockResolvedValue({})
    const user = userEvent.setup()
    render(<ImageUpload label="Signature" testId="sig" url="/files/old.png" onUpload={vi.fn().mockRejectedValue(new Error('Only the platform administrator can change a signature.'))} onRemove={onRemove} />)
    await user.upload(screen.getByTestId('sig-input'), png())
    expect(await screen.findByText(/Only the platform administrator/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(onRemove).toHaveBeenCalled())
    await waitFor(() => expect(screen.getByText('No image yet')).toBeInTheDocument())
  })

  it('read only shows the picture and no buttons', () => {
    render(<ImageUpload label="Signature" url="/files/old.png" readOnly onUpload={vi.fn()} onRemove={vi.fn()} />)
    expect(screen.getByAltText('Signature')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })
})
