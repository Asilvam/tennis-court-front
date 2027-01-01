import Swal from 'sweetalert2';

let confirmationOpen = false;

export type UnsavedEditorContext = 'categories' | 'match-result' | 'membership-payment' | 'news' | 'home-carousel' | 'programming';

export async function confirmDiscardCategoryChanges(
    action: 'leave' | 'reload',
    context: UnsavedEditorContext = 'categories',
): Promise<boolean> {
    if (confirmationOpen) return false;
    confirmationOpen = true;
    try {
        const result = await Swal.fire({
            icon: 'warning',
            title: 'Cambios sin guardar',
            text:
                action === 'reload'
                    ? 'Se descartarán tus cambios pendientes al recargar los datos.'
                    : context === 'programming'
                        ? 'Si sales ahora, perderás los cambios de programación que no has guardado.'
                    : context === 'membership-payment'
                        ? 'Si sales ahora, perderás los datos del pago que no has registrado.'
                    : context === 'match-result'
                        ? 'Si sales ahora, perderás el resultado que no has guardado.'
                        : context === 'news'
                        ? 'Si sales ahora, perderás los cambios de la publicación que no has guardado.'
                        : context === 'home-carousel'
                        ? 'Si sales ahora, perderás los cambios del carrusel que no has guardado.'
                        : 'Si sales ahora, perderás los cambios de categorías y puntajes que no has guardado.',
            showCancelButton: true,
            confirmButtonText:
                action === 'reload'
                    ? 'Descartar y recargar'
                    : 'Descartar y salir',
            cancelButtonText: 'Seguir editando',
            focusCancel: true,
            allowOutsideClick: false,
        });
        return result.isConfirmed;
    } finally {
        confirmationOpen = false;
    }
}
