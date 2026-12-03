/* istanbul ignore file: FontAwesome Font Imports */
// Font Awesome Import start
import { library } from '@fortawesome/fontawesome-svg-core';
// Import fonts like this to avoid tree shaking
import { faCircleQuestion } from '@fortawesome/free-regular-svg-icons/faCircleQuestion';
import { faSquare } from '@fortawesome/free-regular-svg-icons/faSquare';
import { faSquareCheck } from '@fortawesome/free-regular-svg-icons/faSquareCheck';
import { faArrowRightArrowLeft } from '@fortawesome/free-solid-svg-icons/faArrowRightArrowLeft';
import { faBan } from '@fortawesome/free-solid-svg-icons/faBan';
import { faBars } from '@fortawesome/free-solid-svg-icons/faBars';
import { faBell } from '@fortawesome/free-solid-svg-icons/faBell';
import { faBellSlash } from '@fortawesome/free-solid-svg-icons/faBellSlash';
import { faCopy } from '@fortawesome/free-solid-svg-icons/faCopy';
import { faDownload } from '@fortawesome/free-solid-svg-icons/faDownload';
import { faEraser } from '@fortawesome/free-solid-svg-icons/faEraser';
import { faFloppyDisk } from '@fortawesome/free-solid-svg-icons/faFloppyDisk';
import { faGear } from '@fortawesome/free-solid-svg-icons/faGear';
import { faPen } from '@fortawesome/free-solid-svg-icons/faPen';
import { faPlus } from '@fortawesome/free-solid-svg-icons/faPlus';
import { faPowerOff } from '@fortawesome/free-solid-svg-icons/faPowerOff';
import { faRectangleList } from '@fortawesome/free-solid-svg-icons/faRectangleList';
import { faRotateLeft } from '@fortawesome/free-solid-svg-icons/faRotateLeft';
import { faSkullCrossbones } from '@fortawesome/free-solid-svg-icons/faSkullCrossbones';
import { faTrash } from '@fortawesome/free-solid-svg-icons/faTrash';
import { faUpload } from '@fortawesome/free-solid-svg-icons/faUpload';

export default (): void => {
  library.add(
    faSquareCheck,
    faCircleQuestion,
    faSquare,
    faBan,
    faBars,
    faBell,
    faBellSlash,
    faGear,
    faCopy,
    faDownload,
    faEraser,
    faArrowRightArrowLeft,
    faRectangleList,
    faPen,
    faPlus,
    faPowerOff,
    faFloppyDisk,
    faSkullCrossbones,
    faTrash,
    faRotateLeft,
    faUpload,
  );
};
