// Mọi chữ của khung chat theo ngôn ngữ. Thêm chữ mới thì thêm cả vi và en, thiếu một bên là lệnh build báo lỗi.
import * as VI from './kien-thuc.js';
import * as EN from './kien-thuc.en.js';

export const LANGS = ['vi', 'en'];
export const langOf = l => (l === 'en' ? 'en' : 'vi');
/** Nội dung trả lời soạn sẵn. */
export const KB = { vi: VI, en: EN };

/** Chữ trên giao diện. */
export const CHU = {
  vi: {
    label: 'Trợ lý AI Tessy — chỉ hỗ trợ hướng dẫn & giải thích kết quả. Tự động che thông tin cá nhân, không truy cập dữ liệu của tài khoản khác.',
    aiBadge: 'AI',
    disclaimer: 'Tessy là trợ lý AI và có thể mắc sai sót. Vui lòng kiểm tra lại số liệu và sơ đồ cắt trước khi đưa vào sản xuất.',
    imgAsk: 'Đề nghị kiểm tra file .json trong ảnh đính kèm',
    errors: {
      MISSING_PIECE: ['Sơ đồ đang thiếu chi tiết', 'Xử lý cảnh báo thiếu chi tiết'],
      OVERLAP: ['Có chi tiết đang chồng lên nhau', 'Xử lý cảnh báo chồng lấn chi tiết'],
      OUT_OF_FABRIC: ['Có chi tiết vượt mép vải', 'Xử lý cảnh báo chi tiết vượt mép vải'],
      BAD_FILE: ['File đơn hàng chưa đọc được', 'Cấu trúc file đơn hàng'],
    },
    fail: {
      network: ['Mất kết nối mạng', 'Quý khách vui lòng kiểm tra kết nối và bấm Thử lại. Câu hỏi đã được giữ nguyên.'],
      timeout: ['Hệ thống phản hồi chậm hơn dự kiến', 'Quý khách vui lòng bấm Thử lại để gửi lại câu hỏi.'],
      interrupted: ['Câu trả lời bị gián đoạn', 'Phần đã nhận được giữ lại bên trên. Quý khách vui lòng bấm Thử lại để nhận câu trả lời đầy đủ.'],
      server: ['Dịch vụ tạm thời gián đoạn', 'Rất xin lỗi Quý khách vì sự bất tiện này. Quý khách vui lòng thử lại sau ít phút.'],
    },
    screen: name => `Màn hình ${name}`,
    fab: 'Trợ lý hướng dẫn', title: 'Trợ lý TesseraX', clear: 'Xóa lịch sử trò chuyện', closeChat: 'Đóng trợ lý', close: 'Đóng',
    mock: 'Bản chạy thử, nội dung trả lời được biên soạn sẵn.', log: 'Nội dung trò chuyện',
    placeholder: 'Nhập nội dung cần hỗ trợ', input: 'Nội dung cần hỗ trợ', sendQ: 'Gửi câu hỏi', send: 'Gửi', clip: 'Đính kèm file .json hoặc ảnh',
    toDown: 'Xem phần mới nhất', cleared: 'Đã xóa lịch sử trò chuyện.', undo: 'Hoàn tác', pasted: 'Đoạn JSON đã dán', pastedImg: 'Ảnh đã dán',
    hello: 'Kính chào Quý khách', helloText: 'Trợ lý TesseraX sẵn sàng hướng dẫn sử dụng màn hình ', howFix: 'Xem cách xử lý',
    related: 'Nội dung liên quan', topics: 'Chủ đề thường được quan tâm', count: (n, max) => `${n}/${max} ký tự`,
    imgBig: 'Ảnh vượt quá 15 MB. Quý khách vui lòng chọn ảnh có dung lượng nhỏ hơn.', imgBad: 'Không mở được ảnh. Quý khách vui lòng chọn ảnh PNG hoặc JPG khác.',
    fileBig: 'File vượt quá 20 MB. Quý khách vui lòng chọn file có dung lượng nhỏ hơn.', fileType: 'Định dạng chưa được hỗ trợ. Quý khách vui lòng chọn file .json hoặc ảnh PNG, JPG, WebP.',
    attJson: 'Kiểm tra trên thiết bị, không gửi đi.', attMock: 'Bản chạy thử, ảnh không được gửi đi.', attImg: 'Ảnh sẽ được gửi tới trợ lý AI để đọc.', attDrop: 'Bỏ đính kèm',
    local: 'Đã kiểm tra trên thiết bị của Quý khách. Nội dung không được gửi đi.', sentImg: 'Ảnh đã đính kèm', masked: kinds => `Đã che ${kinds} trước khi gửi.`,
    thinking: 'Đang tra cứu tài liệu hướng dẫn', stopReply: 'Dừng trả lời', stop: 'Dừng', replying: 'Trợ lý đang trả lời.',
    copyCode: 'Sao chép đoạn mã', stopped: 'Đã dừng trả lời', resend: 'Gửi lại câu hỏi', retryIn: s => `Thử lại sau ${s} giây`, retry: 'Thử lại', canRetry: 'Quý khách có thể thử lại.',
    busy: ['Hệ thống đang nhận nhiều yêu cầu', 'Quý khách vui lòng chờ trong giây lát trước khi gửi câu hỏi tiếp theo.'],
    unsafe: ['Rất tiếc, trợ lý không thể hỗ trợ yêu cầu này', 'Để bảo mật thông tin, trợ lý không cung cấp cấu hình hệ thống, mã truy cập hoặc dữ liệu của tài khoản khác. Nếu cần hỗ trợ về tài khoản, Quý khách vui lòng liên hệ quản trị viên của doanh nghiệp.'],
    outOfScope: ['Rất tiếc, nội dung này nằm ngoài phạm vi hỗ trợ', 'Trợ lý hỗ trợ hướng dẫn sử dụng TesseraX và giải thích kết quả giác sơ đồ. Quý khách có thể tham khảo các chủ đề bên dưới.'],
    point: 'Chỉ trên màn hình', source: s => `Nguồn: Hướng dẫn, mục ${s}`, copyReply: 'Sao chép câu trả lời', copy: 'Sao chép', up: 'Hữu ích', down: 'Chưa hữu ích',
    copied: 'Đã sao chép.', copyFail: 'Chưa sao chép được. Quý khách vui lòng chọn văn bản để sao chép.', copiedTip: 'Đã sao chép', copyFailTip: 'Chưa sao chép được', voteFail: 'Chưa gửi được đánh giá.',
    done: 'Xong', next: 'Tiếp', stepOf: (i, n) => `Bước ${i} trên ${n}`, notShown: 'Mục này chưa hiển thị trên màn hình hiện tại.', exit: 'Thoát', back: 'Quay lại',
  },
  en: {
    label: 'Tessy AI Assistant — guides usage and explains results only. Automatically masks personal data and never accesses other accounts.',
    aiBadge: 'AI',
    disclaimer: 'Tessy is an AI assistant and can make mistakes. Please double-check cutting figures and markers before production.',
    imgAsk: 'Please check the .json file in the attached image',
    errors: {
      MISSING_PIECE: ['The marker is missing pieces', 'Resolve a missing piece warning'],
      OVERLAP: ['Some pieces overlap', 'Resolve an overlap warning'],
      OUT_OF_FABRIC: ['Some pieces go beyond the fabric edge', 'Resolve a piece beyond the fabric edge'],
      BAD_FILE: ['The order file could not be read', 'Structure of the order file'],
    },
    fail: {
      network: ['No network connection', 'Please check your connection and click Try again. Your question has been kept.'],
      timeout: ['The system is responding more slowly than expected', 'Please click Try again to resend your question.'],
      interrupted: ['The answer was interrupted', 'The part already received is kept above. Please click Try again for the full answer.'],
      server: ['The service is temporarily unavailable', 'We apologise for the inconvenience. Please try again in a few minutes.'],
    },
    screen: name => `${name} page`,
    fab: 'Help assistant', title: 'TesseraX Assistant', clear: 'Clear chat history', closeChat: 'Close assistant', close: 'Close',
    mock: 'Trial version with prepared answers.', log: 'Conversation',
    placeholder: 'Type your question', input: 'Your question', sendQ: 'Send question', send: 'Send', clip: 'Attach a .json file or image',
    toDown: 'Jump to latest', cleared: 'Chat history cleared.', undo: 'Undo', pasted: 'Pasted JSON', pastedImg: 'Pasted image',
    hello: 'Welcome', helloText: 'The TesseraX assistant is ready to help you with: ', howFix: 'See how to fix it',
    related: 'Related topics', topics: 'Popular topics', count: (n, max) => `${n}/${max} characters`,
    imgBig: 'The image is larger than 15 MB. Please choose a smaller one.', imgBad: 'The image could not be opened. Please choose another PNG or JPG image.',
    fileBig: 'The file is larger than 20 MB. Please choose a smaller one.', fileType: 'This format is not supported. Please choose a .json file or a PNG, JPG or WebP image.',
    attJson: 'Checked on your device, not sent anywhere.', attMock: 'Trial version, the image is not sent.', attImg: 'The image will be sent to the AI assistant to read.', attDrop: 'Remove attachment',
    local: 'Checked on your device. The content was not sent anywhere.', sentImg: 'Attached image', masked: kinds => `Masked before sending: ${kinds}.`,
    thinking: 'Searching the user guide', stopReply: 'Stop answering', stop: 'Stop', replying: 'The assistant is answering.',
    copyCode: 'Copy code', stopped: 'Answer stopped', resend: 'Send the question again', retryIn: s => `Try again in ${s} s`, retry: 'Try again', canRetry: 'You can try again now.',
    busy: ['The system is receiving many requests', 'Please wait a moment before sending your next question.'],
    unsafe: ['Sorry, the assistant cannot help with this request', 'To protect information, the assistant does not provide system settings, access keys or data of other accounts. For account support, please contact your company administrator.'],
    outOfScope: ['Sorry, this is outside the scope of support', 'The assistant helps with using TesseraX and explaining nesting results. Please see the topics below.'],
    point: 'Show on screen', source: s => `Source: User guide, ${s}`, copyReply: 'Copy answer', copy: 'Copy', up: 'Helpful', down: 'Not helpful',
    copied: 'Copied.', copyFail: 'Could not copy. Please select the text to copy it.', copiedTip: 'Copied', copyFailTip: 'Could not copy', voteFail: 'Your rating could not be sent.',
    done: 'Done', next: 'Next', stepOf: (i, n) => `Step ${i} of ${n}`, notShown: 'This item is not shown on the current page.', exit: 'Exit', back: 'Back',
  },
};
