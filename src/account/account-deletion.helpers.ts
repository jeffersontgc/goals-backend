/** Palabra que el usuario escribe para confirmar que quiere borrar su cuenta. */
export const DELETE_CONFIRMATION_WORD = 'ELIMINAR';

/** true si la confirmacion es ELIMINAR, sin importar mayusculas ni espacios alrededor. */
export const isDeleteConfirmationValid = (confirmation: string): boolean =>
  confirmation.trim().toUpperCase() === DELETE_CONFIRMATION_WORD;
