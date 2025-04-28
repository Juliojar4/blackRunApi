// Função para sanitizar o texto removendo tags HTML e caracteres indesejados
export const sanitizeText = (value: string): string => {
    if (typeof value !== 'string') {
      return '';
    }
  
    // Remove qualquer tag HTML diretamente sem transformar em entidades
    const noTags = value.replace(/<[^>]*>?/gm, ''); // remove qualquer tag HTML
  
    // Remove qualquer caractere não alfanumérico (com acentos e espaço)
    return noTags.replace(/[^a-zA-Z0-9á-úÁ-Ú\s]/g, '');
  };
  