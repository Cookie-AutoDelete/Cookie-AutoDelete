/**
 * Copyright (c) 2017-2022 Kenny Do and CAD Team (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/graphs/contributors)
 * Licensed under MIT (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/blob/3.X.X-Branch/LICENSE)
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
import * as React from 'react';
import { connect } from 'react-redux';
import { Dispatch } from 'redux';
import { clearActivities } from '../../../redux/Actions';
import { ReduxAction } from '../../../typings/ReduxConstants';
import ActivityTable from '../../common_components/ActivityTable';
import IconButton from '../../common_components/IconButton';

interface OwnProps {
  style?: React.CSSProperties;
}

interface DispatchProps {
  onClearActivityLogClick: () => void;
}

type ActivityLogProps = OwnProps & DispatchProps;

class ActivityLog extends React.Component<ActivityLogProps> {
  public render() {
    const { style, onClearActivityLogClick } = this.props;
    return (
      <div style={style}>
        <h1>{browser.i18n.getMessage('cleanupLogText')}</h1>
        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            marginBottom: '10px',
          }}
        >
          <IconButton
            iconName="trash"
            text={browser.i18n.getMessage('clearLogsText')}
            onClick={() => onClearActivityLogClick()}
            className="btn-warning"
          />
        </div>
        <ActivityTable />
      </div>
    );
  }
}

const mapDispatchToProps = (dispatch: Dispatch<ReduxAction>) => ({
  onClearActivityLogClick() {
    dispatch(clearActivities());
  },
});

export default connect(null, mapDispatchToProps)(ActivityLog);
